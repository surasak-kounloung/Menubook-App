#!/usr/bin/env bash
# Rehearses a package from deploy/local/build-release.sh as the VM runs it, on the dev machine (Docker only; never
# on the VM): Node v26.14.0 from .tmp/build-cache/ at /opt/node/v26.14.0, the package extracted at
# /srv/menubook/releases/<id> with /srv/menubook/current pointing at it, run as the non-root user menubook, no
# npm ci and no build, against a throwaway postgres:17 on a throwaway internal network (no internet), with a
# test-only .env of dummy values (never the real .env).
# Checks: the package carries a real domain instead of example.com, sharp loads, check:env, payload migrate, create-admin, the app started with the ExecStart of the package's
# menubook.service answers 200 on /api/users/me and /vsq-backoffice/login, and 404 on / and on a missing page with a
# trailing slash while the database has no page; with --import, 200 on the pages.
# Prints the anonymous memory peak of each memory-heavy step, run alone: "anon" in the app container's memory.stat,
# sampled every second (the measure release.sh uses). Probes and check:site run in a second
# container that shares the app's network, so their memory is not counted in the app's.
# --import: mounts the legacy site and the WordPress uploads read-only, stops the app, runs the dry run and the
# real import (--strict), then starts the app and runs check:site against the imported data.
# Everything it creates (containers, network, volume; names unique to the run) is removed on exit. It builds the
# image menubook-prebuilt-test (debian:bullseye + libatomic1, which the VM has, + the menubook user) once.
# Usage: bash deploy/test/prebuilt.test.sh <path>/menubook-<id>-built.tar.gz [--import <legacy site dir> <wp-uploads dir>]
# Exit 0 only when every check passes.
set -euo pipefail

usage() {
  echo "ใช้: bash deploy/test/prebuilt.test.sh <path>/menubook-<id>-built.tar.gz [--import <โฟลเดอร์เว็บเดิม> <โฟลเดอร์ wp-uploads>]" >&2
  exit 2
}
die() {
  echo "$*" >&2
  exit 1
}

[ $# -eq 1 ] || [ $# -eq 4 ] || usage
pkg="$1" legacy='' wp=''
if [ $# -eq 4 ]; then
  [ "$2" = --import ] || usage
  legacy="$3" wp="$4"
  [ -f "$legacy/index.html" ] || die "ไม่พบ $legacy/index.html (โฟลเดอร์เว็บเดิม)"
  [ -d "$wp" ] || die "ไม่พบโฟลเดอร์ $wp"
fi
[ -f "$pkg" ] || die "ไม่พบไฟล์ $pkg"
base="$(basename "$pkg")"
[[ "$base" =~ ^menubook-([0-9]{8}-[0-9]{6}-[0-9a-f]{7})-built\.tar\.gz$ ]] ||
  die "ชื่อไฟล์ต้องเป็นรูปแบบ menubook-<yyyymmdd>-<HHMMSS>-<sha7>-built.tar.gz (ได้ $base)"
id="${BASH_REMATCH[1]}"

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
node_version=v26.14.0
node_tar="$repo/.tmp/build-cache/node-$node_version-linux-x64.tar.gz"
[ -f "$node_tar" ] || die "ไม่พบ $node_tar ให้รัน deploy/local/build-release.sh ก่อน"
export MSYS_NO_PATHCONV=1 # Git Bash must not rewrite /srv/... arguments for docker.exe
hostpath() { (cd "$1" && { pwd -W 2> /dev/null || pwd; }); }
hostfile() { echo "$(hostpath "$(dirname "$1")")/$(basename "$1")"; }

run="pbt-$(date +%Y%m%d%H%M%S)-$$"
net="menubook-$run" vol="menubook-$run-srv" db="menubook-$run-db" app="menubook-$run-app" cli="menubook-$run-cli"
logs="$(mktemp -d)"

# shellcheck disable=SC2329 # invoked by the EXIT trap
cleanup() {
  local rc=$?
  trap '' HUP INT TERM
  trap - EXIT
  set +e
  # -v: also the anonymous volume that the postgres image declares for its data
  docker rm -f -v "$cli" "$app" "$db" > /dev/null 2>&1
  docker network rm "$net" > /dev/null 2>&1
  docker volume rm "$vol" > /dev/null 2>&1
  rm -rf "$logs"
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

fails=0
ok() { echo "ผ่าน: $1"; }
bad() { echo "ไม่ผ่าน: $1"; fails=$((fails + 1)); }
mem_lines=()

# as_mb <container> <command>: runs the command as menubook in /srv/menubook/current with a clean environment, like mb
as_mb() {
  docker exec "$1" runuser -u menubook -- env -i HOME=/srv/menubook/home \
    PATH=/opt/node/$node_version/bin:/usr/local/bin:/usr/bin:/bin LANG=C.UTF-8 bash -c "cd /srv/menubook/current && $2"
}
# The peak of "anon" in the container's own cgroup, sampled every second
mem_start() { # mem_start <container>
  docker exec "$1" bash -c 'rm -f /tmp/sampler.stop; echo 0 > /tmp/sampler.peak'
  # shellcheck disable=SC2016 # expanded in the container
  docker exec -d "$1" bash -c 'peak=0
    while [ ! -e /tmp/sampler.stop ]; do
      while read -r k v; do
        if [ "$k" = anon ]; then
          if [ "$v" -gt "$peak" ]; then peak=$v; echo "$peak" > /tmp/sampler.peak; fi
          break
        fi
      done < /sys/fs/cgroup/memory.stat
      sleep 1
    done'
}
mem_stop() { # mem_stop <container> <label>: records "<label>: <MB> MB"
  local bytes
  docker exec "$1" touch /tmp/sampler.stop
  sleep 2
  bytes="$(docker exec "$1" cat /tmp/sampler.peak)"
  mem_lines+=("$2: $((bytes / 1048576)) MB")
  echo "หน่วยความจำ $2: $((bytes / 1048576)) MB (anon)"
}
app_start() { # the ExecStart of the package's deploy/systemd/menubook.service, as the VM runs it
  docker exec -d "$app" runuser -u menubook -- env -i HOME=/srv/menubook/home \
    PATH=/opt/node/$node_version/bin:/usr/local/bin:/usr/bin:/bin LANG=C.UTF-8 \
    bash -c "cd /srv/menubook/current && exec $exec_start > /tmp/app.log 2>&1"
}
app_stop() { # TERM to every process of menubook in the app container (the app is the only one), KILL after 30 s
  # shellcheck disable=SC2016
  docker exec -u 990 "$app" bash -c 'kill -TERM -1 2> /dev/null
    for _ in $(seq 1 30); do kill -0 -1 2> /dev/null || exit 0; sleep 1; done
    kill -KILL -1 2> /dev/null; exit 0'
}
probe() { # probe <log> <path>...: waits for /api/users/me = 200 (90 s), then GETs each path (no redirects)
  local log="$1"
  shift
  as_mb "$cli" "node /srv/menubook/pbt/probe.mjs 90 $*" > "$logs/$log" 2>&1 || true
  cat "$logs/$log"
}
expect_200() { # expect_200 <log> <label> <path>...
  local log="$1" label="$2" p
  shift 2
  for p in "$@"; do
    if grep -qx -- "$p 200" "$logs/$log"; then ok "$label: $p ตอบ 200"; else bad "$label: $p ตอบ 200"; fi
  done
}
show_app_log() { docker exec "$app" tail -n 30 /tmp/app.log 2> /dev/null || true; }

echo "--- เตรียม (run $run)"
docker build -q -t menubook-prebuilt-test - > /dev/null << 'DOCKERFILE'
FROM debian:bullseye
RUN { apt-get update -qq && apt-get install -y -qq --no-install-recommends libatomic1 > /dev/null; } \
 || { echo "deb http://archive.debian.org/debian bullseye main" > /etc/apt/sources.list \
      && apt-get update -qq && apt-get install -y -qq --no-install-recommends libatomic1 > /dev/null; } \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --system --user-group --uid 990 --home-dir /srv/menubook/home --shell /usr/sbin/nologin menubook
DOCKERFILE
pw="$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')"
secret="$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')"
admin_pw="$(od -An -N12 -tx1 /dev/urandom | tr -d ' \n')"
docker network create --internal "$net" > /dev/null
docker volume create "$vol" > /dev/null
docker run -d --name "$db" --network "$net" -e POSTGRES_USER=menubook -e POSTGRES_PASSWORD="$pw" \
  -e POSTGRES_DB=menubook_prod postgres:17 > /dev/null
mounts=(-v "$vol:/srv/menubook" -v "$(hostfile "$node_tar"):/cache/node.tar.gz:ro")
if [ -n "$legacy" ]; then
  mounts+=(-v "$(hostpath "$legacy"):/legacy:ro" -v "$(hostpath "$wp"):/wp:ro")
  # On the dev machine the legacy folder holds menubook-app/ (and its .env): hidden behind an empty tmpfs
  if [ -d "$legacy/menubook-app" ]; then
    mounts+=(--tmpfs '/legacy/menubook-app:ro,size=1k')
  fi
fi
docker run -d --name "$app" --network "$net" "${mounts[@]}" -v "$(hostfile "$pkg"):/pkg/$base:ro" \
  menubook-prebuilt-test sleep infinity > /dev/null
docker run -d --name "$cli" --network "container:$app" "${mounts[@]}" menubook-prebuilt-test sleep infinity > /dev/null

# As on the VM (docs/deploy-vm.md 3.2, 3.3 and release.sh): root-owned layout, menubook owns the release,
# shared/media, shared/import and home/
docker exec -i -e ID="$id" -e BASE="$base" -e DB="$db" -e PW="$pw" -e SECRET="$secret" "$app" bash -s << 'SETUP'
set -euo pipefail
install -d -m 0755 /opt/node/v26.14.0 /srv/menubook/releases /srv/menubook/shared /srv/menubook/pbt
tar -xzf /cache/node.tar.gz -C /opt/node/v26.14.0 --strip-components=1 --no-same-owner
install -d -o menubook -g menubook -m 0755 /srv/menubook/shared/media /srv/menubook/shared/import
install -d -o menubook -g menubook -m 0700 /srv/menubook/home
rel="/srv/menubook/releases/$ID"
install -d -o menubook -g menubook -m 0700 "$rel"
tar -xzf "/pkg/$BASE" -C "$rel" --no-same-owner
chown -R menubook:menubook "$rel"
ln -sfn "releases/$ID" /srv/menubook/current
(
  umask 077
  printf 'DATABASE_URL=postgres://menubook:%s@%s:5432/menubook_prod\nPAYLOAD_SECRET=%s\nMEDIA_DIR=/srv/menubook/shared/media\nALLOWED_ORIGINS=https://menubook.example\n' \
    "$PW" "$DB" "$SECRET" > /srv/menubook/shared/.env
)
chown menubook:menubook /srv/menubook/shared/.env
ln -sfn /srv/menubook/shared/.env "$rel/.env"
chown -h menubook:menubook "$rel/.env"
SETUP
if docker exec "$app" bash -c 'cd /srv/menubook/current/deploy && ls nginx/menubook.*.conf nginx/menubook-new.*.conf > /dev/null &&
  ! grep -rE "menubook(-new)?\.example\.com" . && ! ls nginx | grep -F example.com'; then
  ok "deploy/ ในแพ็กเกจใช้โดเมนจริง ไม่มี example.com"
else
  bad "deploy/ ในแพ็กเกจใช้โดเมนจริง ไม่มี example.com"
fi
docker exec "$cli" bash -c "install -d -m 0755 /opt/node/$node_version && tar -xzf /cache/node.tar.gz -C /opt/node/$node_version --strip-components=1 --no-same-owner"
docker exec -i "$app" bash -c 'cat > /srv/menubook/pbt/probe.mjs' << 'JS'
// node probe.mjs <timeout s> <path>...: waits until /api/users/me answers 200, then prints "<path> <status>"
const base = 'http://127.0.0.1:3000'
const [timeout, ...paths] = process.argv.slice(2)
const deadline = Date.now() + Number(timeout) * 1000
let ready = false
while (!ready && Date.now() < deadline) {
  try {
    const res = await fetch(`${base}/api/users/me`)
    await res.arrayBuffer()
    ready = res.status === 200
  } catch {}
  if (!ready) await new Promise((resolve) => setTimeout(resolve, 1000))
}
if (!ready) {
  console.log(`/api/users/me did not answer 200 within ${timeout} s`)
  process.exit(1)
}
for (const path of paths) {
  const res = await fetch(base + path, { redirect: 'manual' })
  await res.arrayBuffer()
  console.log(`${path} ${res.status}`)
}
JS
for _ in $(seq 1 60); do
  if docker exec "$db" pg_isready -q -h 127.0.0.1 -U menubook -d menubook_prod; then break; fi
  sleep 1
done
if docker exec "$app" grep -q '^anon ' /sys/fs/cgroup/memory.stat; then
  ok "อ่าน anon จาก memory.stat ของ container ได้"
else
  die "ไม่ผ่าน: อ่าน anon จาก /sys/fs/cgroup/memory.stat ของ container ไม่ได้"
fi

echo "--- Node และ sharp"
info_node="$(as_mb "$app" "sed -n 's/^node=//p' .release-info")"
here_node="$(as_mb "$app" "node -v")"
if [ "$info_node" = "$node_version" ] && [ "$here_node" = "$node_version" ]; then
  ok "Node ของแพ็กเกจและของ container เป็น $node_version"
else
  bad "Node ของแพ็กเกจ ($info_node) และของ container ($here_node) ต้องเป็น $node_version"
fi
if as_mb "$app" "node -e \"const s = require('sharp'); console.log('sharp ' + s.versions.sharp + ', libvips ' + s.versions.vips)\""; then
  ok "require('sharp') โหลดได้"
else
  bad "require('sharp') โหลดได้"
fi

echo "--- check:env"
if as_mb "$app" "npm run check:env"; then ok "check:env"; else bad "check:env"; fi

echo "--- migrate"
mem_start "$app"
start=$SECONDS
if as_mb "$app" "npm run migrate"; then ok "payload migrate ($((SECONDS - start)) วินาที)"; else bad "payload migrate"; fi
mem_stop "$app" "migrate"
[ "$fails" -eq 0 ] || die "หยุด: ขั้นก่อนหน้าไม่ผ่าน"

echo "--- create-admin"
if as_mb "$app" "ADMIN_PASSWORD=$admin_pw npm run create-admin -- --email rehearsal@example.com --name Rehearsal"; then
  ok "create-admin"
else
  bad "create-admin"
fi

echo "--- next start"
exec_start="$(as_mb "$app" "sed -n 's/^ExecStart=//p' deploy/systemd/menubook.service")"
[ -n "$exec_start" ] || die "ไม่ผ่าน: ไม่พบ ExecStart ใน deploy/systemd/menubook.service ของแพ็กเกจ"
echo "เริ่ม app ด้วย ExecStart ของ menubook.service: $exec_start"
mem_start "$app"
app_start
probe start1 /api/users/me /vsq-backoffice/login / /no-such-page/
expect_200 start1 "ฐานข้อมูลหลัง migrate" /api/users/me /vsq-backoffice/login
# The database has no page yet, so every public page is a 404 that the page itself renders (getPageView finds
# nothing, then notFound()): / here, 200 only after the import. A public URL with a trailing slash goes through the
# beforeFiles rewrite in next.config.ts first.
for p in / /no-such-page/; do
  if grep -qx -- "$p 404" "$logs/start1"; then
    ok "ฐานข้อมูลยังไม่มีหน้า: $p ตอบ 404"
  else
    bad "ฐานข้อมูลยังไม่มีหน้า: $p ตอบ 404"
  fi
done
sleep 3
mem_stop "$app" "app หลังเริ่มและโหลดหน้า (ฐานข้อมูลหลัง migrate)"
if ! grep -qx '/api/users/me 200' "$logs/start1" || ! grep -qx '/ 404' "$logs/start1" ||
  ! grep -qx '/no-such-page/ 404' "$logs/start1"; then
  show_app_log
fi
echo "หยุด app"
app_stop

if [ -n "$legacy" ]; then
  echo "--- นำเข้า: dry run (app หยุดอยู่)"
  mem_start "$app"
  start=$SECONDS
  rc=0
  as_mb "$app" "npm run migrate:legacy -- --legacy /legacy --wp-uploads /wp --strict --dry-run --report-dir /srv/menubook/shared/import/report-dry-run" > "$logs/dry" 2>&1 || rc=$?
  elapsed=$((SECONDS - start))
  mem_stop "$app" "นำเข้า dry run"
  tail -n 5 "$logs/dry"
  if [ "$rc" -eq 0 ] && grep -q 'ผล: ตรวจแล้ว ไฟล์รูปครบ พร้อมนำเข้าจริง' "$logs/dry"; then
    ok "dry run ($elapsed วินาที)"
  else
    bad "dry run (รหัส $rc)"
    tail -n 40 "$logs/dry"
  fi

  echo "--- นำเข้าจริง --strict (app หยุดอยู่)"
  mem_start "$app"
  start=$SECONDS
  rc=0
  as_mb "$app" "npm run migrate:legacy -- --legacy /legacy --wp-uploads /wp --strict --report-dir /srv/menubook/shared/import/report-import" > "$logs/import" 2>&1 || rc=$?
  elapsed=$((SECONDS - start))
  mem_stop "$app" "นำเข้าจริง"
  tail -n 5 "$logs/import"
  if [ "$rc" -eq 0 ] && grep -q 'ผล: เรียบร้อย นำเข้าครบทุกรายการ' "$logs/import"; then
    ok "นำเข้าจริง ($((elapsed / 60)) นาที $((elapsed % 60)) วินาที)"
  else
    bad "นำเข้าจริง (รหัส $rc)"
    tail -n 40 "$logs/import"
  fi
  docker exec "$app" bash -c 'echo "รูปใน shared/media: $(find /srv/menubook/shared/media -type f | wc -l) ไฟล์ $(du -sm /srv/menubook/shared/media | cut -f1) MB"'

  echo "--- next start หลังนำเข้า และ check:site"
  mem_start "$app"
  app_start
  probe start2 /api/users/me / /en/ /vsq-backoffice/login
  expect_200 start2 "หลังนำเข้า" /api/users/me / /en/ /vsq-backoffice/login
  mem_start "$cli"
  start=$SECONDS
  rc=0
  as_mb "$cli" "npm run check:site -- --base http://127.0.0.1:3000 --legacy /legacy" > "$logs/site" 2>&1 || rc=$?
  elapsed=$((SECONDS - start))
  mem_stop "$cli" "check:site (container ของตัวเอง ไม่นับใน app)"
  sleep 3
  mem_stop "$app" "app หลังเริ่ม โหลดหน้า และ check:site (ข้อมูลที่นำเข้า)"
  tail -n 3 "$logs/site"
  if [ "$rc" -eq 0 ] && grep -Eq '^ตรวจ [0-9]+ หน้า รูป [0-9]+ รูป: ผ่าน' "$logs/site"; then
    ok "check:site ($((elapsed / 60)) นาที $((elapsed % 60)) วินาที)"
  else
    bad "check:site (รหัส $rc)"
    tail -n 40 "$logs/site"
    show_app_log
  fi
  echo "หยุด app"
  app_stop
fi

echo "--- path ของ release ใน .next/server"
docker exec "$app" bash -c "cd /srv/menubook/releases/$id && echo \"พบ /srv/menubook/releases/$id ใน .next/server \$(grep -roF '/srv/menubook/releases/$id' .next/server | wc -l) ครั้ง ใน \$(grep -rlF '/srv/menubook/releases/$id' .next/server | wc -l) ไฟล์\""

echo
echo "--- หน่วยความจำ (anon สูงสุด ของแต่ละขั้นที่รันลำพัง)"
printf '%s\n' "${mem_lines[@]}"
echo
if [ "$fails" -ne 0 ]; then
  echo "ล้ม $fails รายการ"
  exit 1
fi
echo "ผ่านทั้งหมด"
