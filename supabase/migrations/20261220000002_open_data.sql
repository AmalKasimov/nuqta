-- Layer A: open data tables, filled by scripts/ingest (docs/07 section A). Geometry is WGS84.
create table pois (
  id text primary key,
  name text,
  category text,
  brand text,
  lon double precision not null,
  lat double precision not null,
  geom geometry(Point, 4326) generated always as (st_setsrid(st_makepoint(lon, lat), 4326)) stored,
  props jsonb not null default '{}'::jsonb
);
create index pois_geom_gix on pois using gist (geom);
create index pois_category_ix on pois (category);
create index pois_name_trgm_ix on pois using gin (name gin_trgm_ops);

create table pts_mvd_cameras (
  id bigint generated always as identity primary key,
  kind text,
  address text,
  lon double precision not null,
  lat double precision not null,
  geom geometry(Point, 4326) generated always as (st_setsrid(st_makepoint(lon, lat), 4326)) stored
);
create index pts_mvd_cameras_gix on pts_mvd_cameras using gist (geom);

create table pts_atms (
  id bigint generated always as identity primary key,
  bank text,
  address text,
  lon double precision not null,
  lat double precision not null,
  geom geometry(Point, 4326) generated always as (st_setsrid(st_makepoint(lon, lat), 4326)) stored
);
create index pts_atms_gix on pts_atms using gist (geom);

create table pts_kindergartens (
  id bigint generated always as identity primary key,
  name text,
  is_private boolean,
  lon double precision not null,
  lat double precision not null,
  geom geometry(Point, 4326) generated always as (st_setsrid(st_makepoint(lon, lat), 4326)) stored
);
create index pts_kindergartens_gix on pts_kindergartens using gist (geom);

create table pts_transit (
  id bigint generated always as identity primary key,
  kind text,
  name text,
  lon double precision not null,
  lat double precision not null,
  geom geometry(Point, 4326) generated always as (st_setsrid(st_makepoint(lon, lat), 4326)) stored
);
create index pts_transit_gix on pts_transit using gist (geom);

create table buildings (
  id text primary key,
  class text,
  num_floors integer,
  height_m numeric,
  footprint_m2 numeric,
  geom geometry(Polygon, 4326) not null
);
create index buildings_gix on buildings using gist (geom);

create table pop_shares (
  id bigint generated always as identity primary key,
  lon double precision not null,
  lat double precision not null,
  geom geometry(Point, 4326) generated always as (st_setsrid(st_makepoint(lon, lat), 4326)) stored,
  women_share numeric,
  youth_share numeric,
  children_share numeric,
  elderly_share numeric
);
create index pop_shares_gix on pop_shares using gist (geom);

create table pop_h3 (
  h3 text primary key,
  population numeric not null,
  geom geometry(Polygon, 4326)
);

create table ookla_tiles (
  quadkey text primary key,
  tests integer,
  devices integer,
  geom geometry(Polygon, 4326)
);

create table rent_listings (
  id text primary key,
  price_usd numeric,
  area_m2 numeric,
  lon double precision,
  lat double precision,
  geom geometry(Point, 4326) generated always as (st_setsrid(st_makepoint(lon, lat), 4326)) stored,
  listed_on date
);
create index rent_listings_gix on rent_listings using gist (geom);

create table weather_hourly (
  ts timestamptz primary key,
  temperature_c numeric,
  precipitation_mm numeric
);

create table holidays (
  day date primary key,
  kind text not null
);

create table car_tiers (
  make_model text primary key,
  tier text not null,
  income_weight numeric not null
);
