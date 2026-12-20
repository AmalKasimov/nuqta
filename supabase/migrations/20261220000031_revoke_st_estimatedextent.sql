-- QA 20.12 (минор). Не применено к облаку: применяет человек после ревью.
--
-- st_estimatedextent (PostGIS) — SECURITY DEFINER, по умолчанию исполняется ролями anon/authenticated через
-- PostgREST RPC (/rest/v1/rpc/st_estimatedextent) и читает статистику любых таблиц схемы. Приложению она не нужна:
-- сервер ходит ключом service_role, карта считается в map_grid/map_districts. Снимаем execute у public, anon, authenticated
-- для всех перегрузок, какие есть. Функции принадлежат supabase_admin: если роль миграции не может отозвать
-- права (нет членства в supabase_admin), блок пишет notice и не валит миграцию — тогда снять через поддержку/дашборд.
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where p.proname = 'st_estimatedextent' and n.nspname in ('public', 'extensions')
  loop
    begin
      execute format('revoke execute on function %s from public, anon, authenticated', f);
    exception when others then
      raise notice 'revoke % : %', f, sqlerrm;
    end;
    begin
      execute format('revoke execute on function %s from public, anon, authenticated granted by supabase_admin', f);
    exception when others then
      raise notice 'revoke % (granted by supabase_admin): %', f, sqlerrm;
    end;
  end loop;
end $$;

-- spatial_ref_sys: права на таблицу выдал её владелец supabase_admin; миграция от postgres их не снимает
-- (см. 20261220000030 — там revoke в обёртке и pre-request хук PostgREST, который режет запись anon/authenticated).
-- Полное снятие грантов — только от supabase_admin (поддержка Supabase); RLS на эту таблицу включить нельзя.
