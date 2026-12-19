#!/usr/bin/env bash
# Поднимает локальный «Supabase» для тестов: БД nuqta_local + PostgREST (:3101) + прокси /rest/v1 (:3100).
# Потом: eval "$(scripts/local-supabase/up.sh env)" && pnpm test   → контрактные и роут-тесты идут в обоих режимах.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
SECRET="local-only-jwt-secret-at-least-32-characters"
if [ "${1:-}" = "env" ]; then
  key=$(node -e '
    const c=require("crypto");const b=(o)=>Buffer.from(JSON.stringify(o)).toString("base64url");
    const h=b({alg:"HS256",typ:"JWT"}),p=b({role:"service_role",iss:"local"});
    console.log(h+"."+p+"."+c.createHmac("sha256",process.argv[1]).update(h+"."+p).digest("base64url"));' "$SECRET")
  echo "export NEXT_PUBLIC_SUPABASE_URL=http://localhost:3100 SUPABASE_SERVICE_ROLE_KEY=$key NUQTA_NO_POSTGIS=1"
  exit 0
fi
createdb nuqta_local 2>/dev/null || true
python3 -I "$here/prepare.py" | psql -q -v ON_ERROR_STOP=1 -d nuqta_local >/dev/null
cat > "$here/.postgrest.conf" <<CONF
db-uri = "postgres://authenticator:local@localhost:5432/nuqta_local"
db-schemas = "public"
db-anon-role = "anon"
jwt-secret = "$SECRET"
server-port = 3101
CONF
pkill -f "postgrest $here/.postgrest.conf" 2>/dev/null || true
pkill -f "$here/proxy.mjs" 2>/dev/null || true
nohup postgrest "$here/.postgrest.conf" >"$here/.postgrest.log" 2>&1 &
nohup node "$here/proxy.mjs" >"$here/.proxy.log" 2>&1 &
sleep 1
echo "local supabase up: http://localhost:3100 (PostgREST :3101, db nuqta_local)"
