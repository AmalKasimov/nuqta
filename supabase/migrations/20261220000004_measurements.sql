-- Layer B: camera measurement. Only 15-minute aggregates are stored; no video, frames, faces or plates (docs/07 B4).
create table measure_options (
  days integer primary key check (days in (1, 3, 7, 30)),
  label text not null,
  gives text not null
);

create table measurements (
  id text primary key default gen_random_uuid()::text,
  org_id uuid not null references orgs (id),
  session_id text not null,
  address_id text not null references addresses (id),
  ordered_by text not null default 'entrepreneur' check (ordered_by in ('entrepreneur', 'landlord')),
  days integer not null check (days in (1, 3, 7, 30)),
  starts_on date not null,
  ends_on date not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'running', 'done', 'offline')),
  demo boolean not null default false,
  calibration jsonb,
  created_at timestamptz not null default now()
);
create index measurements_session_ix on measurements (session_id);
create index measurements_address_ix on measurements (address_id);

create table camera_installs (
  id text primary key default gen_random_uuid()::text,
  measurement_id text not null references measurements (id) on delete cascade,
  lon double precision,
  lat double precision,
  height_m numeric,
  azimuth_deg numeric,
  fov_deg numeric,
  photo_ref text,
  installer_id text references users (id),
  facade_owner_consent boolean not null default false
);

create table lines_zones (
  id text not null,
  measurement_id text not null references measurements (id) on delete cascade,
  label text not null,
  kind text not null check (kind in ('line', 'zone')),
  frame_geometry jsonb,
  primary key (measurement_id, id)
);

create table agg_15m (
  measurement_id text not null references measurements (id) on delete cascade,
  camera_id text not null,
  line_or_zone_id text not null,
  ts_15m timestamptz not null,
  class text not null,
  direction text not null,
  count integer not null check (count >= 0),
  dwell_p50 numeric,
  dwell_p90 numeric,
  primary key (measurement_id, camera_id, line_or_zone_id, ts_15m, class, direction)
);

create table agg_people_15m (
  measurement_id text not null references measurements (id) on delete cascade,
  ts_15m timestamptz not null,
  age_band text not null check (age_band in ('15-24', '25-44', '45-64', '65+', 'unknown')),
  gender text not null check (gender in ('m', 'f', 'unknown')),
  count integer not null check (count >= 0),
  primary key (measurement_id, ts_15m, age_band, gender)
);

create table agg_cars_15m (
  measurement_id text not null references measurements (id) on delete cascade,
  ts_15m timestamptz not null,
  make_model text not null,
  parked_or_passing text not null check (parked_or_passing in ('parked', 'passing')),
  count integer not null check (count >= 0),
  primary key (measurement_id, ts_15m, make_model, parked_or_passing)
);

create table measurement_quality_15m (
  measurement_id text not null references measurements (id) on delete cascade,
  camera_id text not null,
  ts_15m timestamptz not null,
  fps numeric,
  frames_processed_pct numeric,
  occlusion_pct numeric,
  light_level numeric,
  camera_ok boolean not null,
  primary key (measurement_id, camera_id, ts_15m)
);

create table calibration_counts (
  measurement_id text not null references measurements (id) on delete cascade,
  camera_id text not null,
  phase text not null check (phase in ('install', 'removal')),
  manual_count integer not null,
  camera_count integer not null,
  primary key (measurement_id, camera_id, phase)
);

-- Snapshot reports: numbers in an issued report do not change retroactively (docs/07 section C).
create table reports (
  id text primary key default gen_random_uuid()::text,
  org_id uuid not null references orgs (id),
  type text not null check (type in ('shortlist', 'address', 'measurement', 'passport')),
  ref_id text not null,
  snapshot jsonb not null,
  model_version text references model_versions (id),
  created_at timestamptz not null default now(),
  unique (type, ref_id)
);
