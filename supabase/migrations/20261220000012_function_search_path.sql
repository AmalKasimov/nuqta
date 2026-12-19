-- Supabase advisor: pin search_path on our functions; PostGIS st_estimatedextent (security definer) not callable from the API.
-- Each statement tolerates a missing function (local harness without PostGIS skips map/shortlist RPCs).
do $$
declare s text;
begin
  foreach s in array array[
    'alter function public.find_shortlist(text, text[], double precision, double precision, double precision, numeric, integer) set search_path = public',
    'alter function public.demo_org_id() set search_path = public',
    'alter function public.map_grid(text) set search_path = public',
    'alter function public.map_districts(text) set search_path = public',
    'alter function public.rate_hit(text, integer, integer) set search_path = public',
    'revoke execute on function public.st_estimatedextent(text, text) from anon, authenticated',
    'revoke execute on function public.st_estimatedextent(text, text, text) from anon, authenticated',
    'revoke execute on function public.st_estimatedextent(text, text, text, boolean) from anon, authenticated'
  ] loop
    begin
      execute s;
    exception when others then
      raise notice '%: %', s, sqlerrm;
    end;
  end loop;
end $$;
