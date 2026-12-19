-- RLS scaffolding. No auth in the demo: server routes use the service role (bypasses RLS);
-- the anon key may read reference data only. Org-scoped tables are limited to the demo org.
create or replace function demo_org_id() returns uuid
language sql stable
as $$ select coalesce(nullif(current_setting('app.demo_org_id', true), ''), '00000000-0000-4000-8000-00000000d3a0')::uuid $$;

do $$
declare t text;
begin
  -- reference / open data: public read
  foreach t in array array[
    'model_versions', 'formats', 'format_weights', 'districts', 'grid_cells', 'ingest_runs', 'pois', 'pts_mvd_cameras',
    'pts_atms', 'pts_kindergartens', 'pts_transit', 'buildings', 'pop_shares', 'pop_h3', 'ookla_tiles', 'rent_listings',
    'weather_hourly', 'holidays', 'car_tiers', 'measure_options'
  ] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for select using (true)', t || '_read', t);
  end loop;

  -- org-scoped tables: demo org only
  foreach t in array array['orgs', 'users', 'addresses', 'requests', 'shortlists', 'passports', 'measurements', 'reports'] loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

create policy orgs_demo on orgs for select using (id = demo_org_id());
create policy users_demo on users for select using (org_id = demo_org_id());
create policy addresses_demo on addresses for select using (org_id = demo_org_id());
create policy requests_demo on requests for select using (org_id = demo_org_id());
create policy shortlists_demo on shortlists for select using (org_id = demo_org_id());
create policy passports_demo on passports for select using (org_id = demo_org_id());
create policy measurements_demo on measurements for select using (org_id = demo_org_id());
create policy reports_demo on reports for select using (org_id = demo_org_id());

-- child tables: enabled with no anon policy (service role only)
do $$
declare t text;
begin
  foreach t in array array[
    'premises', 'address_context', 'address_scores', 'address_sections', 'shortlist_items', 'tenant_requests', 'camera_installs',
    'lines_zones', 'agg_15m', 'agg_people_15m', 'agg_cars_15m', 'measurement_quality_15m', 'calibration_counts'
  ] loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;
