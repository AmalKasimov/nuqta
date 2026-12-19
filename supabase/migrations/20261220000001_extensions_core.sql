-- Nuqta: extensions + core reference tables (docs/07 section C).
create extension if not exists postgis;
create extension if not exists pg_trgm;
-- h3-pg is optional (docs/03): when the platform lacks it, H3 is computed in the ingest script.
do $$
begin
  create extension if not exists h3;
exception when others then
  raise notice 'h3 extension not available, skipping: %', sqlerrm;
end $$;

-- Demo organisation. No auth in the hackathon build: every row belongs to DEMO_ORG_ID.
create table orgs (
  id uuid primary key,
  name text not null,
  created_at timestamptz not null default now()
);

create table users (
  id text primary key,
  org_id uuid not null references orgs (id),
  name text not null,
  role text not null check (role in ('entrepreneur', 'landlord', 'realtor', 'installer'))
);

create table model_versions (
  id text primary key,
  note text,
  created_at timestamptz not null default now()
);

create table formats (
  key text primary key check (key in ('coffee', 'lavash', 'pharmacy', 'minimarket'))
);

create table format_weights (
  format text not null references formats (key),
  component text not null check (component in ('resident', 'daytime', 'pyatak', 'wealth', 'momentum', 'competition')),
  weight numeric not null,
  model_version text not null references model_versions (id),
  primary key (format, component, model_version)
);

create table districts (
  name text primary key,
  population_k numeric,
  trade_active_2025 integer,
  trade_active_2026 integer,
  trade_growth_pct numeric,
  new_trade_2025 integer,
  new_small_biz_2025 integer,
  private_ent_2026 integer,
  msb_firms integer,
  msb_employees integer,
  msb_payroll_bn_sum numeric,
  avg_monthly_wage_msb_mln numeric,
  msb_jobs_per_1000 numeric,
  new_small_biz_per_1000 numeric,
  housing_usd_m2 numeric
);

-- 500 m grid (2 522 cells). Raw per-cell counters live in `metrics`; the score columns are the draft score from data/.
create table grid_cells (
  id text primary key,
  district text not null,
  lon double precision not null,
  lat double precision not null,
  geom geometry(Polygon, 4326) not null,
  centroid geometry(Point, 4326) generated always as (st_setsrid(st_makepoint(lon, lat), 4326)) stored,
  metrics jsonb not null default '{}'::jsonb,
  score numeric check (score between 0 and 100),
  s_resident numeric,
  s_daytime numeric,
  s_pyatak numeric,
  s_wealth numeric,
  s_momentum numeric,
  s_competition numeric
);
create index grid_cells_geom_gix on grid_cells using gist (geom);
create index grid_cells_centroid_gix on grid_cells using gist (centroid);
create index grid_cells_district_ix on grid_cells (district);

create table ingest_runs (
  id bigint generated always as identity primary key,
  source text not null,
  rows_loaded integer not null default 0,
  warnings jsonb not null default '[]'::jsonb,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
