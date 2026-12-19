-- User data is read only by server routes with the service role. The demo-org select policies from migration 6 let the
-- anon key read every session's requests, shortlists, passports and measurements: dropped. Open data stays public-read.
drop policy if exists orgs_demo on orgs;
drop policy if exists users_demo on users;
drop policy if exists addresses_demo on addresses;
drop policy if exists requests_demo on requests;
drop policy if exists shortlists_demo on shortlists;
drop policy if exists passports_demo on passports;
drop policy if exists measurements_demo on measurements;
drop policy if exists reports_demo on reports;

-- PostGIS reference table: RLS cannot be enabled by the project owner; take API access away instead.
do $$
begin
  revoke all on table spatial_ref_sys from anon, authenticated;
exception when others then
  raise notice 'spatial_ref_sys: %', sqlerrm;
end $$;
