"""Локальная проверка DATA_SOURCE=supabase без Supabase cloud: Postgres + PostgREST.
Нет PostGIS → geometry становится text, st_* — заглушки (карта /api/map/* в этом режиме не проверяется).
Пишет один SQL: роли PostgREST + шим + миграции + сид. Запуск — up.sh.
"""
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[2]
out = [
    "drop schema if exists public cascade; create schema public;",
    "do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;",
    "do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;",
    "do $$ begin create role authenticator login noinherit password 'local'; exception when duplicate_object then null; end $$;",
    "grant anon, service_role to authenticator;",
    "grant usage on schema public to anon, service_role;",
    "alter default privileges in schema public grant all on tables to service_role;",
    "alter default privileges in schema public grant all on functions to service_role;",
    "alter default privileges in schema public grant all on sequences to service_role;",
    # PostGIS shim: geometry as text; only the functions the schema and seed call.
    "create or replace function st_makepoint(x double precision, y double precision) returns text language sql immutable as $$ select 'POINT(' || x || ' ' || y || ')' $$;",
    "create or replace function st_setsrid(g text, srid int) returns text language sql immutable as $$ select g $$;",
    "create or replace function st_makeenvelope(a double precision, b double precision, c double precision, d double precision, srid int) returns text language sql immutable as $$ select 'ENVELOPE(' || a || ' ' || b || ' ' || c || ' ' || d || ')' $$;",
]
for f in sorted((root / "supabase/migrations").glob("*.sql")):
    sql = f.read_text(encoding="utf-8")
    sql = sql.replace("create extension if not exists postgis;", "")
    sql = re.sub(r"geometry\((?:Point|Polygon|MultiPolygon),\s*4326\)", "text", sql)
    sql = re.sub(r"create index \w+ on \w+ using gist \(\w+\);\n", "", sql)
    # RPC с пространственными функциями (find_shortlist, map_*) в шиме не работают: пропускаем тела целиком.
    sql = re.sub(r"create or replace function (find_shortlist|map_grid|map_districts)\(.*?\n\$\$;\n", "", sql, flags=re.S)
    out.append(f"-- {f.name}\n{sql}")
out.append((root / "supabase/seed.sql").read_text(encoding="utf-8"))
out.append("grant all on all tables in schema public to service_role; grant all on all functions in schema public to service_role;")
sys.stdout.write("\n".join(out))
