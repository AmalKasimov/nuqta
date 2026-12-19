-- Per-format cell scores from packages/score (seed computes them; the grid's legacy `score` column is no longer used by the map).
create table cell_scores (
  cell_id text not null references grid_cells (id) on delete cascade,
  format text not null references formats (key),
  score numeric not null check (score between 0 and 100),
  primary key (cell_id, format)
);
create index cell_scores_format_ix on cell_scores (format, score desc);

alter table cell_scores enable row level security;
create policy cell_scores_read on cell_scores for select using (true);

drop function if exists map_grid();
drop function if exists map_districts();

create or replace function map_grid(fmt text default 'coffee')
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
        'properties', jsonb_build_object('id', g.id, 'score', s.score, 'district', g.district)
      ) order by g.id), '[]'::jsonb))
  from grid_cells g
  join cell_scores s on s.cell_id = g.id and s.format = fmt;
$$;

-- District polygons = convex hull of the district's scored cells (no official boundaries in data/).
create or replace function map_districts(fmt text default 'coffee')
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
          'tradeGrowthPct', d.trade_growth_pct, 'bestScore', max(s.score))
      ) as feature
    from districts d
    join grid_cells g on g.district = d.name
    join cell_scores s on s.cell_id = g.id and s.format = fmt
    group by d.name, d.population_k, d.trade_growth_pct
  ) f;
$$;
