-- Server-side helpers called by apps/web/lib/data/supabase.ts through PostgREST rpc.

-- Shortlist candidates: best score first, ties broken by the daytime component (docs/08 section 3).
create or replace function find_shortlist(
  p_format text,
  p_districts text[] default null,
  p_lat double precision default null,
  p_lon double precision default null,
  p_radius_m double precision default null,
  p_rent_max numeric default null,
  p_limit integer default 4
)
returns table (
  address_id text,
  title text,
  district text,
  cell_id text,
  lat double precision,
  lon double precision,
  score numeric,
  reason text,
  daytime numeric,
  top_label text,
  rent_usd numeric
)
language sql
stable
as $$
  select
    a.id,
    a.title,
    a.district,
    a.cell_id,
    a.lat,
    a.lon,
    s.score,
    s.reason,
    (select (c ->> 'value')::numeric from jsonb_array_elements(s.components) c where c ->> 'key' = 'daytime' limit 1) as daytime,
    (select c ->> 'label' from jsonb_array_elements(s.components) c order by (c ->> 'value')::numeric desc limit 1) as top_label,
    (select min(p.rent_usd) from premises p where p.address_id = a.id) as rent_usd
  from address_scores s
  join addresses a on a.id = s.address_id
  where s.format = p_format
    and a.lat is not null
    and (p_districts is null or cardinality(p_districts) = 0 or a.district = any (p_districts))
    and (
      p_lat is null or p_lon is null or p_radius_m is null
      or st_dwithin(a.geom::geography, st_setsrid(st_makepoint(p_lon, p_lat), 4326)::geography, p_radius_m)
    )
    and (
      p_rent_max is null
      or not exists (select 1 from premises p where p.address_id = a.id and p.rent_usd is not null)
      or exists (select 1 from premises p where p.address_id = a.id and p.rent_usd <= p_rent_max)
    )
  order by s.score desc, daytime desc nulls last, a.id
  limit p_limit;
$$;

-- GET /api/map/grid payload as ONE json value (a set-returning RPC would be cut at PostgREST max_rows).
-- Cells with no stats (score is null) are skipped.
create or replace function map_grid()
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'type', 'FeatureCollection',
    'features', coalesce(jsonb_agg(
      jsonb_build_object(
        'type', 'Feature',
        'geometry', st_asgeojson(st_reduceprecision(g.geom, 0.0001))::jsonb,
        'properties', jsonb_build_object('id', g.id, 'score', g.score, 'district', g.district)
      ) order by g.id), '[]'::jsonb))
  from grid_cells g
  where g.score is not null;
$$;

-- District polygons = convex hull of the district's grid cells (no official boundaries in data/).
create or replace function map_districts()
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'type', 'FeatureCollection',
    'features', coalesce(jsonb_agg(f.feature order by f.name), '[]'::jsonb))
  from (
    select d.name,
      jsonb_build_object(
        'type', 'Feature',
        'geometry', st_asgeojson(st_reduceprecision(st_convexhull(st_collect(g.geom)), 0.0001))::jsonb,
        'properties', jsonb_build_object(
          'district', d.name, 'population', round(d.population_k * 1000),
          'tradeGrowthPct', d.trade_growth_pct, 'bestScore', max(g.score))
      ) as feature
    from districts d
    join grid_cells g on g.district = d.name
    where g.score is not null
    group by d.name, d.population_k, d.trade_growth_pct
  ) f;
$$;
