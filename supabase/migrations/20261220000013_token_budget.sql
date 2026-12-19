-- Daily Claude token budget for the whole service: over it, chat answers with rules (no model). Service role only.
create table llm_usage_daily (
  day date primary key default (now() at time zone 'utc')::date,
  tokens bigint not null default 0
);
alter table llm_usage_daily enable row level security;

create or replace function tokens_today() returns bigint
language sql stable set search_path = public
as $$ select coalesce((select tokens from llm_usage_daily where day = (now() at time zone 'utc')::date), 0) $$;

create or replace function tokens_add(p_tokens bigint) returns void
language sql set search_path = public
as $$
  insert into llm_usage_daily (day, tokens) values ((now() at time zone 'utc')::date, p_tokens)
  on conflict (day) do update set tokens = llm_usage_daily.tokens + excluded.tokens
$$;
revoke execute on function tokens_today() from public, anon, authenticated;
revoke execute on function tokens_add(bigint) from public, anon, authenticated;
