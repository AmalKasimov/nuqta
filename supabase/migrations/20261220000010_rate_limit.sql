-- Rate limit for /api/chat (every request can call Claude). Serverless instances share no memory, so hits live here.
-- key = sha256 of the client IP (no raw IPs stored); rows older than the window are deleted on each hit.
create table rate_hits (
  key text not null,
  ts timestamptz not null default now()
);
create index rate_hits_key_ts_ix on rate_hits (key, ts);
alter table rate_hits enable row level security; -- service role only

-- One atomic step: drop expired hits, count, record the hit if under the limit.
create or replace function rate_hit(p_key text, p_window_s integer, p_limit integer)
returns table (allowed boolean, retry_after_s integer)
language plpgsql
as $$
declare
  n integer;
  oldest timestamptz;
begin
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
