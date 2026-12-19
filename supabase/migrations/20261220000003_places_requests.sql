-- Addresses (shared point for shortlists and passports), scores, requests, shortlists, passports (docs/07 section C).
create table addresses (
  id text primary key default gen_random_uuid()::text,
  org_id uuid not null references orgs (id),
  title text not null,
  address text not null default '',
  district text,
  cell_id text references grid_cells (id),
  lon double precision,
  lat double precision,
  geom geometry(Point, 4326) generated always as (st_setsrid(st_makepoint(lon, lat), 4326)) stored,
  verdict text,
  created_at timestamptz not null default now()
);
create index addresses_geom_gix on addresses using gist (geom);
create index addresses_district_ix on addresses (district);
create index addresses_title_trgm_ix on addresses using gin (title gin_trgm_ops);

create table premises (
  id text primary key default gen_random_uuid()::text,
  address_id text not null references addresses (id) on delete cascade,
  area_m2 numeric,
  floor integer,
  free_from date,
  rent_usd numeric,
  landlord_id text references users (id)
);
create index premises_address_ix on premises (address_id);

-- Context per radius (300 / 500 / 1000 m): population, POI counts, cameras, ATMs, Ookla, rent.
create table address_context (
  address_id text not null references addresses (id) on delete cascade,
  radius_m integer not null check (radius_m in (300, 500, 1000)),
  metrics jsonb not null default '{}'::jsonb,
  as_of date,
  primary key (address_id, radius_m)
);

create table address_scores (
  address_id text not null references addresses (id) on delete cascade,
  format text not null references formats (key),
  score numeric not null check (score between 0 and 100),
  reason text,
  components jsonb not null default '[]'::jsonb,
  model_version text references model_versions (id),
  primary key (address_id, format)
);
create index address_scores_format_score_ix on address_scores (format, score desc);

-- Card sections: people / nearby / money / district / rent / sources, facts carry their own SourceRef.
create table address_sections (
  address_id text not null references addresses (id) on delete cascade,
  key text not null check (key in ('people', 'nearby', 'money', 'district', 'rent', 'sources')),
  title text not null,
  sort integer not null default 0,
  facts jsonb not null default '[]'::jsonb,
  list jsonb,
  primary key (address_id, key)
);

create table requests (
  id text primary key default gen_random_uuid()::text,
  org_id uuid not null references orgs (id),
  session_id text not null,
  text text,
  format text not null references formats (key),
  districts text[],
  rent_max_usd numeric,
  near jsonb,
  fields jsonb,
  created_at timestamptz not null default now()
);
create index requests_session_ix on requests (session_id);

create table shortlists (
  id text primary key default gen_random_uuid()::text,
  org_id uuid not null references orgs (id),
  request_id text not null references requests (id) on delete cascade,
  session_id text not null,
  created_at timestamptz not null default now()
);
create index shortlists_session_ix on shortlists (session_id, created_at desc);

create table shortlist_items (
  shortlist_id text not null references shortlists (id) on delete cascade,
  n integer not null check (n > 0),
  address_id text not null references addresses (id),
  score numeric not null,
  reason text not null,
  primary key (shortlist_id, n)
);

create table passports (
  id text primary key default gen_random_uuid()::text,
  org_id uuid not null references orgs (id),
  session_id text not null,
  owner_id text references users (id),
  address_id text not null references addresses (id),
  premise_id text references premises (id),
  token text not null unique,
  title text not null,
  area_m2 numeric not null check (area_m2 > 0),
  free_from text not null,
  facts jsonb not null default '[]'::jsonb,
  formats jsonb not null default '[]'::jsonb,
  views integer not null default 0,
  created_at timestamptz not null default now()
);
create index passports_session_ix on passports (session_id);

create table tenant_requests (
  id text primary key default gen_random_uuid()::text,
  passport_id text not null references passports (id) on delete cascade,
  format text not null references formats (key),
  requested_on date not null,
  status text not null check (status in ('new', 'in_progress', 'closed'))
);
create index tenant_requests_passport_ix on tenant_requests (passport_id);
