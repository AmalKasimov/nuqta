-- Аудит 20.12, п. 37. Не применено к облаку: применяет человек после ревью.
--
-- 1) rate_hits не чистился: rate_hit удалял старые строки только своего ключа, а ключи без cookie/с ротацией
--    сессий копятся вечно. Теперь ~1 из 50 вызовов удаляет всё старше суток (самое длинное окно в коде — 1 час).
create or replace function rate_hit(p_key text, p_window_s integer, p_limit integer)
returns table (allowed boolean, retry_after_s integer)
language plpgsql
set search_path = public
as $$
declare
  n integer;
  oldest timestamptz;
begin
  if random() < 0.02 then
    delete from rate_hits where ts < now() - interval '1 day';
  end if;
  perform pg_advisory_xact_lock(hashtext(p_key));
  delete from rate_hits where key = p_key and ts < now() - make_interval(secs => p_window_s);
  select count(*), min(ts) into n, oldest from rate_hits where key = p_key;
  if n >= p_limit then
    return query select false, greatest(1, ceil(extract(epoch from (oldest + make_interval(secs => p_window_s) - now())))::integer);
  else
    insert into rate_hits (key) values (p_key);
    return query select true, 0;
  end if;
end $$;
revoke execute on function rate_hit(text, integer, integer) from public, anon, authenticated;

-- Разовая чистка накопленного.
delete from rate_hits where ts < now() - interval '1 day';
create index if not exists rate_hits_ts_ix on rate_hits (ts);

-- 2) spatial_ref_sys (PostGIS) пишется ключом anon: таблица принадлежит supabase_admin, поэтому revoke от postgres
--    в миграции 11 молча ничего не снял, а RLS включить нельзя. Делаем два шага:
--    а) ещё раз снимаем права, в том числе выданные supabase_admin (сработает, если роль миграции в него входит);
do $$
begin
  revoke insert, update, delete, truncate on table public.spatial_ref_sys from anon, authenticated;
exception when others then
  raise notice 'spatial_ref_sys revoke: %', sqlerrm;
end $$;
do $$
begin
  revoke insert, update, delete, truncate on table public.spatial_ref_sys from anon, authenticated granted by supabase_admin;
exception when others then
  raise notice 'spatial_ref_sys revoke (granted by supabase_admin): %', sqlerrm;
end $$;

--    б) страховка на уровне API: pre-request хук PostgREST отклоняет запись в spatial_ref_sys от anon/authenticated.
--       service_role (сервер приложения) и любые чтения не затрагиваются. Ошибка внутри хука не должна валить API —
--       все current_setting с missing_ok.
create or replace function public.api_pre_request() returns void
language plpgsql
stable
set search_path = public
as $$
declare
  r text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::json ->> 'role', current_setting('role', true), '');
  m text := coalesce(current_setting('request.method', true), 'GET');
  p text := coalesce(current_setting('request.path', true), '');
begin
  if r in ('anon', 'authenticated') and m not in ('GET', 'HEAD', 'OPTIONS') and p ~* '^/?spatial_ref_sys' then
    raise sqlstate 'PGRST' using
      message = json_build_object('code', '403', 'message', 'read-only table')::text,
      detail = json_build_object('status', 403, 'headers', json_build_object())::text;
  end if;
end $$;
revoke execute on function public.api_pre_request() from public;
grant execute on function public.api_pre_request() to anon, authenticated, service_role;

do $$
begin
  alter role authenticator set pgrst.db_pre_request = 'public.api_pre_request';
  notify pgrst, 'reload config';
exception when others then
  raise notice 'db_pre_request: %', sqlerrm;
end $$;
