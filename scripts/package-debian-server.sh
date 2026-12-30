#!/usr/bin/env bash
# Manual GitHub-hosted packaging. Restrict source to main's recorded history.
set -euo pipefail
[[ "$GITHUB_REF" == refs/heads/main && "$CI_RUNNER_KIND" == github-hosted ]] || exit 64
[[ "$SOURCE_SHA" =~ ^[0-9a-f]{40}$ && "$(git rev-parse HEAD)" == "$GITHUB_SHA" ]] || exit 64
[[ "$(git rev-parse "$SOURCE_SHA^{commit}")" == "$SOURCE_SHA" ]] || exit 64
git merge-base --is-ancestor "$SOURCE_SHA" "$GITHUB_SHA" || exit 64
version=$(git show "$SOURCE_SHA:package.json" | jq -er .version)
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9a-zA-Z.-]+)?$ ]] || exit 64
slug=${SOURCE_SHA:0:12}
api="4allpass-backend:$slug"
web="4allpass-web:$slug"
out="$PWD/dist/server"
mkdir -p dist
mkdir "$out"
A=$(mktemp -d)
mkdir "$A/src"
git archive "$SOURCE_SHA" -- backend frontend packages package.json package-lock.json |
  tar -xf - -C "$A/src"
test ! -e "$A/src/.env"
test ! -e "$A/src/backend/.env"
test ! -e "$A/src/frontend/.env"
printf 'source=%s\nworkflow=%s\nrun=%s\nattempt=%s\n' \
  "$SOURCE_SHA" "$GITHUB_SHA" "$GITHUB_RUN_ID" "$GITHUB_RUN_ATTEMPT" > "$out/server-build.txt"
docker version --format '{{.Server.Version}}' >> "$out/server-build.txt"
flags=(--platform linux/amd64 --provenance=false --label "org.opencontainers.image.revision=$SOURCE_SHA")
docker build "${flags[@]}" -t "$api" "$A/src/backend"
docker build "${flags[@]}" -t "$web" -f "$A/src/frontend/Dockerfile" "$A/src"
package="4AllPass_${version}_server_amd64.oci.tar.gz"
describe() {
  docker image inspect "$api" "$web" --format '{{json .RepoTags}} {{.Id}} {{.Os}}/{{.Architecture}} {{index .Config.Labels "org.opencontainers.image.revision"}}'
}
describe > "$A/before"
docker image save "$api" "$web" | gzip -1n > "$out/$package"
(cd "$out" && sha256sum "$package" > "$package.sha256" && sha256sum -c "$package.sha256")
docker image rm "$api" "$web"
docker image load -i "$out/$package"
describe > "$A/after"
cmp "$A/before" "$A/after"
cat "$A/after" >> "$out/server-build.txt"
for image in "$api" "$web"; do
  test "$(docker image inspect "$image" --format '{{.Os}}/{{.Architecture}} {{index .Config.Labels "org.opencontainers.image.revision"}}')" = "linux/amd64 $SOURCE_SHA"
done

# Disposable internal network, no published ports or host data mounts.
N="ap4-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
docker network create --internal "$N" > /dev/null
test "$(docker network inspect "$N" --format '{{.Internal}}')" = true
docker run -d --name "$N-pg" --network "$N" --network-alias postgres --tmpfs /var/lib/postgresql/data -e POSTGRES_USER=fixture -e POSTGRES_PASSWORD=fixture-only -e POSTGRES_DB=fixture postgres:16-alpine@sha256:e7642ac3e515e24afb33f63eb6a21f3326e4c0ae6110129f5ef206ee48502c93
docker run -d --name "$N-redis" --network "$N" --network-alias redis --tmpfs /data redis:7-alpine@sha256:7f7d30b7fdd09467bac58198a1f166dd69789d348d4fe859cccb20e0cf287fbe redis-server --save '' --appendonly no
for _ in {1..30}; do
  if docker exec "$N-pg" pg_isready -U fixture -h 127.0.0.1 -d fixture; then break; fi
  sleep 1
done
docker exec "$N-pg" pg_isready -U fixture -h 127.0.0.1 -d fixture
db=postgresql+asyncpg://fixture:fixture-only@postgres:5432
params=(--network "$N" -e FOURALLPASS_DATABASE_URL="$db/fixture" -e FOURALLPASS_REDIS_URL=redis://redis:6379/0 -e FOURALLPASS_PROFILE=server -e FOURALLPASS_ENVIRONMENT=production -e FOURALLPASS_SESSION_BACKEND=redis -e FOURALLPASS_SESSION_SECRET=synthetic-fixture-only-for-server-package-123456)
sql() { docker exec -i "$N-pg" psql -v ON_ERROR_STOP=1 -At -U fixture -d "$@"; }
docker run --rm "${params[@]}" "$api" alembic upgrade e8c271ac0421
test "$(sql fixture -c 'SELECT version_num FROM alembic_version')" = e8c271ac0421
sql fixture <<'SQL'
INSERT INTO users (id,email,is_active) VALUES ('11111111-1111-4111-8111-111111111111','test@example.invalid',true);
INSERT INTO vaults (id,owner_user_id,crypto_protocol_version) VALUES ('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111',1);
INSERT INTO vault_snapshots(id,vault_id,revision,vault_key_version,crypto_protocol_version) VALUES
('33333333-3333-4333-8333-333333333333','22222222-2222-4222-8222-222222222222',1,1,1),
('44444444-4444-4444-8444-444444444444','22222222-2222-4222-8222-222222222222',2,1,1);
UPDATE vaults SET active_snapshot_id='44444444-4444-4444-8444-444444444444';
SQL
previous="select row_to_json(t) from (select u.*,v.*,s.* from users u join vaults v on v.owner_user_id=u.id join vault_snapshots s on s.vault_id=v.id order by s.revision) t"
before=$(sql fixture -c "$previous")
test "$(printf '%s\n' "$before" | wc -l)" = 2
restore() {
 docker exec "$N-pg" createdb -U fixture "$1"
 docker exec "$N-pg" pg_dump -Fc -U fixture -d fixture | docker exec -i "$N-pg" pg_restore --exit-on-error -U fixture -d "$1"
}
restore baseline
docker run --rm "${params[@]}" "$api" alembic upgrade head
test "$(sql fixture -c 'SELECT version_num FROM alembic_version')" = f91a20d541ac
test "$before" = "$(sql fixture -c "$previous")"
test "$before" = "$(sql baseline -c "$previous")"
test "$(sql baseline -c 'SELECT version_num FROM alembic_version')" = e8c271ac0421
echo 'PASS isolated e8c271ac0421 copy and f91a20d541ac migration match both revisions with active pointer'
guard() { local target=$1; shift; docker run --rm "${params[@]}" -e FOURALLPASS_RESTORE_TEST_URL="$db/$target" "$api" python restore_guard.py --postgres "$@"; }
ref=$(guard fixture --reference)
restore restored
guard restored --check "$ref"
sql restored -c "UPDATE users SET email='changed@example.invalid'"
if guard restored --check "$ref" > "$A/negative-$slug" 2>&1; then exit 82; fi
grep -q 'Restore check failed' "$A/negative-$slug"
echo 'PASS altered restore denied'
docker run -d --name "$N-api" --network-alias backend "${params[@]}" "$api"
docker run -d --name "$N-web" --network "$N" --network-alias web "$web"
docker exec -i "$N-api" python - <<'PY'
import urllib.request as u,urllib.error as e,json,time
def req(p):
 try: return u.urlopen("http://web:8080"+p,timeout=4)
 except e.HTTPError as ex: return ex
for i in range(35):
 try:
  r=req('/api/v1/health')
  if r.status==200: break
 except OSError: pass
 time.sleep(1)
else: raise RuntimeError('health timeout')
h=json.load(r)
assert h['status']=='ok' and h['database'] is True and h['redis'] is True and h['profile']=='server'
print('PASS nginx > server > PostgreSQL + Redis')
for path in ['/','/sw.js','/api/v1/vaults','/assets/missing.js']:
 r=req(path)
 print(path,r.status)
 assert r.status=={'/':200,'/sw.js':200,'/api/v1/vaults':401,'/assets/missing.js':404}[path]
 assert r.headers.get('X-Frame-Options')=='DENY'
 if path=='/sw.js': assert 'no-store' in r.headers.get('Cache-Control','')
PY
dir="$A/web-files-$slug"
mkdir "$dir"
docker cp "$N-web:/usr/share/nginx/html/." "$dir"
node --input-type=module -e 'import {checkPwaShell} from "./scripts/check-pwa-shell.mjs";await checkPwaShell(process.argv[1])' "$dir"
docker inspect --format '{{.Name}} {{.HostConfig.NetworkMode}} {{json .HostConfig.PortBindings}} {{json .HostConfig.Binds}}' "$N-api" "$N-web" "$N-pg" "$N-redis"
docker rm -f "$N-web" "$N-api" "$N-pg" "$N-redis"
docker network rm "$N"
echo 'PASS package smoke tests' | tee -a "$out/server-build.txt"
