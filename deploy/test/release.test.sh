#!/usr/bin/env bash
# Control-flow test of release.sh and rollback.sh in a debian:bookworm-slim container, with stub commands
# (systemd-run, systemctl, docker, npm, curl) and a fake /srv/menubook tree. Needs Docker only.
# Run on the dev machine: bash deploy/test/release.test.sh
set -euo pipefail

if [ -z "${MB_IN_CONTAINER:-}" ]; then
  here="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && { pwd -W 2>/dev/null || pwd; })"
  export MSYS_NO_PATHCONV=1
  docker build -q -t menubook-deploy-test - > /dev/null <<'DOCKERFILE'
FROM debian:bookworm-slim
RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends openssl curl ca-certificates \
    > /dev/null && useradd --system --home-dir /srv/menubook --shell /usr/sbin/nologin menubook
DOCKERFILE
  exec docker run --rm -e MB_IN_CONTAINER=1 -v "$here:/deploy:ro" menubook-deploy-test \
    bash /deploy/test/release.test.sh
fi

# ---- inside the container ----
fails=0
ok() { echo "ผ่าน: $1"; }
bad() { echo "ไม่ผ่าน: $1"; fails=$((fails + 1)); }
check() { # check <description> <command...>
  local d="$1"; shift
  if "$@" > /dev/null 2>&1; then ok "$d"; else bad "$d"; fi
}
contains() { grep -qF -- "$2" "$1"; }
expect_rc() { # expect_rc <want> <description> <log>: compares $rc, shows the log when different
  if [ "$rc" -eq "$1" ]; then ok "$2"; else bad "$2 (ได้ $rc ควรเป็น $1)"; cat "$3"; fi
}

ctl=/ctl calls=/work/calls.log
mkdir -p "$ctl" /work /fakecg/system.slice/fake.scope
chmod 755 /work
: > "$calls"
chmod 666 "$calls"
# The build's memory: anon is 117 MB; file (page cache) and memory.current are large, and must not be counted
printf 'anon 123456789\nfile 2000000000\n' > /fakecg/system.slice/fake.scope/memory.stat
echo 2123456789 > /fakecg/system.slice/fake.scope/memory.current

# ---- stub commands, first on PATH ----
stub() { printf '#!/bin/bash\n%s\n' "$2" > "/usr/local/bin/$1"; chmod 755 "/usr/local/bin/$1"; }
# A named scope (--unit=) records its pid, so the systemctl stub can stop it like systemd stops a scope
# shellcheck disable=SC2016 # the stub bodies are meant to expand $* when they run
stub systemd-run 'echo "systemd-run $*" >> /work/calls.log
for a in "$@"; do case "$a" in --unit=*) echo $$ > "/work/scope-${a#--unit=}.pid" ;; esac; done
while [ "$1" != "--" ]; do shift; done; shift; exec "$@"'
cat > /usr/local/bin/systemctl <<'STUB'
#!/bin/bash
echo "systemctl $*" >> /work/calls.log
if [ "$1" = show ]; then echo /system.slice/fake.scope; fi
if [ "$1" = restart ] && [ -e /ctl/fail-restart ]; then exit 1; fi
if [ "$1" = stop ] && [ -f "/work/scope-${2%.scope}.pid" ]; then
  # Like stopping a real scope: TERM every process in it (the recorded process and all its descendants),
  # then wait until they are gone
  tree() { local c; for c in $(awk -v p="$1" '$4 == p {print $1}' /proc/[0-9]*/stat 2> /dev/null); do tree "$c"; done; echo "$1"; }
  pids="$(tree "$(cat "/work/scope-${2%.scope}.pid")")"
  kill -TERM $pids 2> /dev/null
  for _ in $(seq 1 50); do
    alive=0
    for p in $pids; do
      s="$(cut -d' ' -f3 "/proc/$p/stat" 2> /dev/null)"
      if [ -n "$s" ] && [ "$s" != Z ]; then alive=1; fi
    done
    [ "$alive" -eq 0 ] && break
    sleep 0.1
  done
fi
exit 0
STUB
chmod 755 /usr/local/bin/systemctl
stub docker 'echo "docker $*" >> /work/calls.log
case "$*" in
  *pg_dump*) [ -e /ctl/fail-dump ] && exit 1; echo FAKEDUMP ;;
  *pg_restore*) cat > /dev/null; [ -e /ctl/fail-restore ] && exit 1 ;;
esac
exit 0'
stub curl 'echo "curl $*" >> /work/calls.log
cat /ctl/health-status 2>/dev/null || echo 200'
# shellcheck disable=SC2016
stub npm 'echo "npm $*" >> /work/calls.log
# a compromised dependency: tamper with what root might run or install from the release folder
tamper() {
  for f in deploy/bin/menubook-backup.sh deploy/bin/mb deploy/systemd/menubook.service; do
    echo "touch /work/tampered-ran" >> "$f"
  done
}
case "$*" in
  "ci "*) echo "home=$HOME" >> /work/calls.log
          echo "oom_score_adj=$(cat /proc/self/oom_score_adj)" >> /work/calls.log
          tamper
          [ -e /ctl/fail-npm-ci ] && exit 1
          mkdir -p node_modules/.bin
          # with /ctl/slow-build the build says it started and then takes long, for the signal cases
          printf "#!/bin/sh\nif [ -e /ctl/slow-build ]; then echo next-started >> /work/calls.log; sleep 60; fi\nsleep 2\nmkdir -p .next/cache\necho x > .next/cache/c\necho id > .next/BUILD_ID\n" > node_modules/.bin/next
          chmod 755 node_modules/.bin/next ;;
  "run check:env") tamper ;;
  "run create-admin"*) echo "child-env-admin=$ADMIN_PASSWORD" >> /work/calls.log ;;
  "run migrate") if [ -e /ctl/slow-migrate ]; then echo migrate-started >> /work/calls.log; sleep 5; fi
                 [ -e /ctl/fail-migrate ] && exit 1 ;;
  "run check:site"*) [ -e /ctl/fail-site ] && exit 1 ;;
esac
exit 0'
# Node as mb runs it (the VM has /opt/node/v26.14.0); /ctl/node-version plays another Node
# shellcheck disable=SC2016
stub node 'echo "node $*" >> /work/calls.log
if [ "$1" = -v ]; then cat /ctl/node-version 2> /dev/null || echo v26.14.0; fi'
mkdir -p /ctl
rm -f /ctl/*

root="$(mktemp -d /work/root.XXXXXX)"
chmod 755 "$root"
export MENUBOOK_ROOT="$root" MENUBOOK_SYSTEMD_DIR="$root/etc-systemd" MB_CGROUP_FS=/fakecg
export HEALTH_TIMEOUT=3 MIN_FREE_MB=1 LEGACY_DIR=/legacy-fake
mkdir -p "$MENUBOOK_SYSTEMD_DIR"
bash /deploy/bin/init-env.sh > /dev/null # the real layout: owners and modes
mkdir -p "$root/shared/media/2026/12/09"
chown -R menubook:menubook "$root/shared/media"
echo "image-bytes" > "$root/shared/media/2026/12/09/a.webp"
env_sum="$(sha256sum "$root/shared/.env")"
media_sum="$(cd "$root/shared/media" && find . -type f -exec sha256sum {} + | sort)"

# A fake project tarball: the real deploy/ files plus a package.json, members at the archive root like git archive
# writes them (no ./ member, whose mode would replace the staging folder's)
make_tar() { # make_tar <sha7> -> prints the tarball path
  local p="/work/proj-$1"
  rm -rf "$p"; mkdir -p "$p"
  cp -R /deploy "$p/deploy"
  rm -rf "$p/deploy/test/fixtures"
  echo '{"name":"fake"}' > "$p/package.json"
  (cd "$p" && find . -mindepth 1 -maxdepth 1 -printf '%P\n' | tar -czf "/work/menubook-$1.tar.gz" -T -)
  echo "/work/menubook-$1.tar.gz"
}
cur() { basename "$(readlink "$root/current" 2> /dev/null || echo none)"; }
count() { find "$root/releases" -mindepth 1 -maxdepth 1 2> /dev/null | wc -l; }
run() { # run <log> <command...>: sets rc
  local log="$1"; shift
  rc=0
  "$@" > "$log" 2>&1 || rc=$?
}

rel=(bash /deploy/bin/release.sh)
t1="$(make_tar aaaaaaa)"
t2="$(make_tar bbbbbbb)"
t3="$(make_tar ccccccc)"
t4="$(make_tar ddddddd)"
t5="$(make_tar eeeeeee)"
t7="$(make_tar abcdef1)"
t8="$(make_tar abcdef2)"
t9="$(make_tar abcdef3)"

echo "--- --first on an empty tree"
run /work/o1 "${rel[@]}" --first "$t1"
expect_rc 0 "--first ออกด้วย 0" /work/o1
id1="$(cur)"
check "current ชี้ release แรก" test "$id1" != none
check ".env ใน release เป็น symlink ไป shared/.env" test "$(readlink "$root/releases/$id1/.env")" = "$root/shared/.env"
check "พิมพ์บรรทัด build พร้อม 117 MB (anon ของ memory.stat ไม่นับ cache)" grep -Eq '^build: [0-9]+ วินาที หน่วยความจำสูงสุด 117 MB \(ไม่นับ cache ของไฟล์\)$' /work/o1
check "build และ npm ci รันด้วย oom_score_adj 1000 (choom)" contains "$calls" "oom_score_adj=1000"
check "ลบ .next/cache หลัง build" test ! -e "$root/releases/$id1/.next/cache"
check "ลบ .next/cache ผ่าน mb (เทียบกับ prebuilt ที่ไม่รันขั้นนี้)" contains "$calls" "rm -rf .next/cache"
check "ไม่ลบ .next/BUILD_ID" test -e "$root/releases/$id1/.next/BUILD_ID"
check "release ที่สำเร็จมี .release-ok" test -f "$root/releases/$id1/.release-ok"
check "build ใช้ MemoryMax=1800M" contains "$calls" "MemoryMax=1800M"
check "npm ci ใช้ MemoryMax=1500M" contains "$calls" "MemoryMax=1500M"
check "ไม่รัน check:site เมื่อ --first" bash -c "! grep -q 'check:site' $calls"
check "ตั้ง enable และ restart" bash -c "grep -q 'systemctl enable menubook' $calls && grep -q 'systemctl restart menubook' $calls"
check "daemon-reload" contains "$calls" "systemctl daemon-reload"
check "ติดตั้ง unit" test -f "$MENUBOOK_SYSTEMD_DIR/menubook.service" -a -f "$MENUBOOK_SYSTEMD_DIR/menubook-backup.timer"
check "ติดตั้ง mb และ check-nginx.sh ใน bin" test -x "$root/bin/mb" -a -x "$root/bin/check-nginx.sh" -a -x "$root/bin/check-neighbours.sh" -a -x "$root/bin/rollback.sh"
check "ติดตั้ง 50x.html" test -f "$root/shared/errors/50x.html"
check "ไม่ติดตั้งไฟล์ Nginx" test ! -e "$MENUBOOK_SYSTEMD_DIR/menubook-app.conf" -a ! -d "$root/nginx"
check "มี dump pre-<id>" bash -c "ls $root/backups/db/menubook_prod-*-pre-$id1.dump"
check "บอก path ของ dump ก่อน migrate" grep -Eq "^dump ก่อน migrate: $root/backups/db/menubook_prod-[0-9]{8}-[0-9]{4}-pre-$id1\.dump$" /work/o1
check "release เป็นของ menubook" test "$(stat -c %U "$root/releases/$id1/package.json")" = menubook
check "โฟลเดอร์ release เป็น menubook 0700" test "$(stat -c %U:%a "$root/releases/$id1")" = menubook:700

check "ไม่ใช้ไฟล์ที่ถูกแก้ใน release: backup ที่ติดตั้งเหมือนต้นฉบับ" cmp -s /deploy/bin/menubook-backup.sh "$root/bin/menubook-backup.sh"
check "ไม่ใช้ไฟล์ที่ถูกแก้ใน release: mb ที่ติดตั้งเหมือนต้นฉบับ" cmp -s /deploy/bin/mb "$root/bin/mb"
check "ไม่ใช้ไฟล์ที่ถูกแก้ใน release: unit ที่ติดตั้งเหมือนต้นฉบับ" cmp -s /deploy/systemd/menubook.service "$MENUBOOK_SYSTEMD_DIR/menubook.service"
check "สคริปต์ที่ถูกแก้ไม่ถูกรัน" test ! -e /work/tampered-ran
check "release ถูกแก้จริง (การทดสอบมีผล)" grep -q tampered-ran "$root/releases/$id1/deploy/bin/menubook-backup.sh"
check "HOME ของ npm คือ /srv/menubook/home" contains "$calls" "home=/srv/menubook/home"
check "staging ถูกลบ" bash -c "[ -z \"\$(ls -A $root/.staging)\" ]"
check "root/releases/bin/shared เป็นของ root" bash -c "[ \"\$(stat -c %U:%a $root)\" = root:755 ] && [ \"\$(stat -c %U $root/releases $root/bin $root/shared $root/shared/errors | sort -u)\" = root ]"
check "home เป็นของ menubook 0700" test "$(stat -c %U:%a "$root/home")" = menubook:700
check "shared/media เป็นของ menubook" test "$(stat -c %U "$root/shared/media")" = menubook
check "ไม่ใช้ lock ใน $root" test ! -e "$root/.release.lock"

echo "--- mb keeps ADMIN_PASSWORD off every command line"
: > "$calls"
ADMIN_PASSWORD=probe-secret-1 bash /deploy/bin/mb run create-admin > /work/omb 2>&1 || bad "mb run create-admin ล้ม"
check "ลูกเห็น ADMIN_PASSWORD ใน environment" contains "$calls" "child-env-admin=probe-secret-1"
check "ไม่มีรหัสผ่านในบรรทัดคำสั่งของ systemd-run" bash -c "! grep -q 'probe-secret-1' <(grep -v child-env-admin $calls)"
check "systemd-run มี --description" bash -c "grep 'systemd-run' $calls | grep -q -- '--description=menubook mb'"

echo "--- second release (not --first)"
sleep 1
run /work/o2 "${rel[@]}" "$t2"
expect_rc 0 "release ที่สองออกด้วย 0" /work/o2
id2="$(cur)"
check "current เปลี่ยนไป release ใหม่" test "$id2" != "$id1" -a "$id2" != none
check "รัน check:site ด้วย --base และ --legacy" grep -Eq 'npm run check:site -- --base http://127.0.0.1:3000 --legacy /legacy-fake' "$calls"
check "เก็บสอง release" test "$(count)" -eq 2

echo "--- third release prunes to the new one and the previous current"
sleep 1
run /work/o3 "${rel[@]}" "$t3"
expect_rc 0 "release ที่สามออกด้วย 0" /work/o3
id3="$(cur)"
check "เหลือสอง release" test "$(count)" -eq 2
check "เหลือ release ใหม่และ release เดิมของ current" bash -c "test -d $root/releases/$id3 -a -d $root/releases/$id2 -a ! -e $root/releases/$id1"

echo "--- failure before the switch (npm ci fails)"
sleep 1
touch /ctl/fail-npm-ci
before_cur="$(cur)"
run /work/o4 "${rel[@]}" "$t4"
rm -f /ctl/fail-npm-ci
expect_rc 1 "ล้มก่อนสลับ ออกด้วย 1" /work/o4
check "current ยังชี้ที่เดิม" test "$(cur)" = "$before_cur"
check "ลบโฟลเดอร์ release ที่ทำค้างแล้ว" bash -c "[ \$(find $root/releases -mindepth 1 -maxdepth 1 | wc -l) -eq 2 ] && grep -Eq '^ลบโฟลเดอร์ release ที่ทำค้าง $root/releases/[0-9]{8}-[0-9]{6}-ddddddd แล้ว$' /work/o4"
check "ไม่มีโฟลเดอร์ -ddddddd เหลือ" bash -c "! ls $root/releases | grep -q ddddddd"
check "ข้อความล้มเป็นภาษาไทยและไม่บอกคำสั่งย้อนกลับ" bash -c "grep -q 'ไม่ได้สลับ' /work/o4 && ! grep -q rollback.sh /work/o4"

echo "--- failure in migrate keeps current and names the dump"
sleep 1
touch /ctl/fail-migrate
run /work/o4b "${rel[@]}" "$t4"
rm -f /ctl/fail-migrate
expect_rc 1 "migrate ล้ม ออกด้วย 1" /dev/null
check "current ยังชี้ที่เดิม (migrate)" test "$(cur)" = "$before_cur"
check "บอก path ของ dump ก่อน migrate" grep -Eq "^มี dump ของฐานข้อมูลก่อน migrate: $root/backups/db/menubook_prod-.*-pre-[0-9]{8}-[0-9]{6}-ddddddd\.dump " /work/o4b

echo "--- failure in the backup names no dump"
sleep 1
touch /ctl/fail-dump
: > "$calls"
run /work/o4e "${rel[@]}" "$t4"
rm -f /ctl/fail-dump
expect_rc 1 "backup ล้ม ออกด้วย 1" /work/o4e
check "current ยังชี้ที่เดิม (backup)" test "$(cur)" = "$before_cur"
check "ไม่บอกชื่อ dump ที่ไม่ได้สร้าง" bash -c "grep -q 'ขั้น: สำรองฐานข้อมูล' /work/o4e && ! grep -q 'มี dump' /work/o4e"
check "backup ถูกเรียกจริง (การทดสอบมีผล)" grep -q 'pg_dump' "$calls"
check "ไม่รัน migrate เมื่อ backup ล้ม" bash -c "! grep -q 'npm run migrate' $calls"

echo "--- bad tarball name and missing file"
cp "$t4" /work/other.tar.gz
run /work/o4c "${rel[@]}" /work/other.tar.gz
expect_rc 1 "ชื่อไฟล์ผิดรูปแบบ ออกด้วย 1" /dev/null
check "ข้อความชื่อไฟล์ผิดบอกทั้งสองรูปแบบ" bash -c "grep -qF 'menubook-<sha7>.tar.gz' /work/o4c && grep -qF 'menubook-<yyyymmdd>-<HHMMSS>-<sha7>-built.tar.gz' /work/o4c"
run /work/o4d "${rel[@]}" /work/menubook-0000000.tar.gz
expect_rc 1 "ไม่มีไฟล์ ออกด้วย 1" /dev/null
check "ไม่แตะ current" test "$(cur)" = "$before_cur"

echo "--- killed by a signal during the build: cleans up like any failure before the switch"
# TERM goes to release.sh only (kill <pid>): the build keeps running unless release.sh stops its scope.
# HUP and INT go to the whole process group with release.sh piped into tee, like a dropped connection and Ctrl+C:
# tee dies too, so release.sh then writes into a closed pipe.
signal_case() { # signal_case <signal> <pid|group> <tarball> <log>
  local sig="$1" target="$2" tarball="$3" log="$4" pid i lock_free=1 sha
  sha="${tarball##*menubook-}"
  sha="${sha%.tar.gz}"
  sleep 1
  : > "$calls"
  rm -f /work/sig-rc
  touch /ctl/slow-build
  if [ "$target" = pid ]; then
    bash /deploy/bin/release.sh "$tarball" > "$log" 2>&1 &
  else
    # setsid: its own process group to signal. A job started with & has SIGINT ignored, and an ignored signal
    # cannot be trapped, so env puts SIGINT back to default as in a terminal. The wrapper only waits (a trap,
    # not an ignored signal, so release.sh and tee keep the default handling) and keeps release.sh's exit code.
    # shellcheck disable=SC2016 # expanded by the inner bash
    setsid env --default-signal=INT bash -c 'trap : HUP INT TERM; bash /deploy/bin/release.sh "$1" 2>&1 | tee "$2" > /dev/null; echo "${PIPESTATUS[0]}" > /work/sig-rc' _ "$tarball" "$log" &
  fi
  pid=$!
  for i in $(seq 1 150); do
    if grep -q next-started "$calls"; then break; fi
    sleep 0.2
  done
  if [ "$target" = pid ]; then
    kill -s "$sig" "$pid" || true
  else
    kill -s "$sig" -- "-$pid" || true
  fi
  rc=0
  wait "$pid" || rc=$?
  if [ "$target" = group ]; then
    rc="$(cat /work/sig-rc 2> /dev/null || echo 0)"
  fi
  flock -n /run/menubook-release.lock true || lock_free=0
  rm -f /ctl/slow-build
  check "$sig: build เริ่มก่อนส่งสัญญาณ (การทดสอบมีผล)" test "$i" -lt 150
  check "$sig: ออกด้วยรหัสที่ไม่ใช่ 0 (ได้ $rc)" test "$rc" -ne 0
  check "$sig: current ยังชี้ที่เดิม" test "$(cur)" = "$before_cur"
  check "$sig: ไม่มีโฟลเดอร์ release ที่ทำค้างเหลือ" bash -c "[ \$(find $root/releases -mindepth 1 -maxdepth 1 | wc -l) -eq 2 ] && ! ls $root/releases | grep -q $sha"
  check "$sig: staging ว่าง" bash -c "[ -z \"\$(ls -A $root/.staging)\" ]"
  check "$sig: หยุด scope ของ build" grep -Eq '^systemctl stop menubook-build-[0-9]+\.scope$' "$calls"
  check "$sig: lock ว่างทันทีหลังออก (ไม่มีโปรเซสของ build ค้าง)" test "$lock_free" -eq 1
}
signal_case TERM pid "$t7" /work/o4f
check "TERM: บอกว่าล้มก่อนสลับและถูกสั่งหยุด" bash -c "grep -q 'ไม่ได้สลับ' /work/o4f && grep -q 'ถูกสั่งหยุดกลางคัน' /work/o4f"
signal_case HUP group "$t8" /work/o4g
signal_case INT group "$t9" /work/o4h

echo "--- failure after the switch (health never 200)"
sleep 1
echo 503 > /ctl/health-status
run /work/o5 "${rel[@]}" "$t5"
expect_rc 2 "ล้มหลังสลับ ออกด้วย 2" /work/o5
id5="$(cur)"
check "current ชี้ release ใหม่แล้ว" bash -c "[[ '$id5' == *-eeeeeee ]]"
check "พิมพ์คำสั่งย้อนกลับ" contains /work/o5 "$root/bin/rollback.sh"
check "บอกชื่อ dump pre-<id>" contains /work/o5 "pre-$id5"
check "release ที่ไม่ผ่าน health ไม่มี .release-ok" test ! -e "$root/releases/$id5/.release-ok"

echo "--- rollback.sh"
echo 200 > /ctl/health-status
# A newer folder without .release-ok is never a target, even with a .next/BUILD_ID (a prebuilt package always has
# one, and next build writes it before it finishes): left half-made by a release.sh killed with SIGKILL
mkdir -p "$root/releases/99991231-235959-9999999/node_modules" "$root/releases/99991231-235959-9999999/.next"
echo id > "$root/releases/99991231-235959-9999999/.next/BUILD_ID"
: > "$calls"
run /work/o6 bash /deploy/bin/rollback.sh
expect_rc 0 "rollback ออกด้วย 0" /work/o6
check "current ย้อนกลับไป release เดิม" test "$(cur)" = "$id3"
check "rollback ระบุ dump pre-<id> ของ release ที่ถูกย้อน" contains /work/o6 "pre-$id5"
check "rollback เตือนว่าฐานข้อมูลไม่ถูกย้อน" contains /work/o6 "ฐานข้อมูลไม่ถูกย้อน"
check "rollback บอก path ของไฟล์ dump" grep -q "menubook_prod-.*-pre-$id5.dump" /work/o6
check "rollback รัน check:site" grep -q 'npm run check:site -- --base http://127.0.0.1:3000 --legacy /legacy-fake' "$calls"
rm -rf "$root/releases/$id5" "$root/releases/$id2"
run /work/o7 bash /deploy/bin/rollback.sh
expect_rc 1 "rollback ไม่มี release อื่น (มีแต่โฟลเดอร์ที่ไม่มี .release-ok) ออกด้วย 1" /dev/null
check "ไม่เปลี่ยน current" test "$(cur)" = "$id3"
rm -rf "$root/releases/99991231-235959-9999999"

echo "--- rollback.sh when restart fails"
t6="$(make_tar fffffff)"
sleep 1
run /work/o8 "${rel[@]}" "$t6"
[ "$rc" -eq 0 ] || { bad "release เตรียมทดสอบ rollback ล้ม"; cat /work/o8; }
id6="$(cur)"
touch /ctl/fail-restart
run /work/o9 bash /deploy/bin/rollback.sh
rm -f /ctl/fail-restart
expect_rc 2 "restart ล้มหลังสลับ ออกด้วย 2" /work/o9
check "current ชี้ release ก่อนหน้าแล้ว" test "$(cur)" != "$id6"
check "ข้อความบอก current และ journalctl" bash -c "grep -q 'current ชี้ไปที่ release' /work/o9 && grep -q 'journalctl -u menubook -n 100' /work/o9"

echo "--- untouched shared data"
check "shared/.env ไม่เปลี่ยน (sha256sum)" test "$env_sum" = "$(sha256sum "$root/shared/.env")"
check "shared/media ไม่เปลี่ยน" test "$media_sum" = "$(cd "$root/shared/media" && find . -type f -exec sha256sum {} + | sort)"
secret="$(grep -m1 ^PAYLOAD_SECRET= "$root/shared/.env" | cut -d= -f2)"
check "ไม่พิมพ์ค่าใน .env" bash -c '! grep -qF "$1" /work/o1 /work/o2 /work/o3 /work/o4 /work/o5 /work/o6' _ "$secret"

echo "--- prebuilt packages (built on the developer's machine): a fresh tree"
root="$(mktemp -d /work/rootp.XXXXXX)"
chmod 755 "$root"
export MENUBOOK_ROOT="$root" MENUBOOK_SYSTEMD_DIR="$root/etc-systemd"
mkdir -p "$MENUBOOK_SYSTEMD_DIR"
bash /deploy/bin/init-env.sh > /dev/null
env_sum="$(sha256sum "$root/shared/.env")"
rm -f /work/tampered-ran

# A fake built release like deploy/local/build-release.sh makes: the real deploy/ files, node_modules with
# .bin/next (which must never run here), .next/BUILD_ID and .release-info; members at the archive root, no ./
# It also carries .next/cache/keep (build-release.sh removes .next/cache; here it shows that release.sh never runs
# the source mode's rm -rf .next/cache). with-ok: the package carries a .release-ok, which release.sh must drop.
make_built() { # make_built <id> [no-info|bad-id|bad-sha|bad-node|no-build-id|no-next|with-ok] -> prints the tarball path
  local id="$1" variant="${2:-}" p info_id info_sha info_node
  p="/work/built-$id"
  info_id="$id" info_sha="${id##*-}0123456789abcdef0123456789abcdef0" info_node=v26.14.0
  rm -rf "$p"
  mkdir -p "$p/.next/cache" "$p/node_modules/.bin" "$p/node_modules/fake-dep"
  echo keep > "$p/.next/cache/keep"
  cp -R /deploy "$p/deploy"
  rm -rf "$p/deploy/test/fixtures"
  echo '{"name":"fake"}' > "$p/package.json"
  echo dep > "$p/node_modules/fake-dep/index.js"
  echo id > "$p/.next/BUILD_ID"
  printf '#!/bin/sh\necho next-invoked >> /work/calls.log\n' > "$p/node_modules/.bin/next"
  chmod 755 "$p/node_modules/.bin/next"
  case "$variant" in
    bad-id) info_id="20000101-000000-${id##*-}" ;;
    bad-sha) info_sha="fffffff0123456789abcdef0123456789abcdef0" ;;
    bad-node) info_node=v24.11.0 ;;
    no-build-id) rm "$p/.next/BUILD_ID" ;;
    no-next) rm "$p/node_modules/.bin/next" ;;
    with-ok) touch "$p/.release-ok" ;;
  esac
  if [ "$variant" != no-info ]; then
    printf 'id=%s\nsha=%s\nnode=%s\nbuilt=2026-12-01T10:00:00+07:00\n' "$info_id" "$info_sha" "$info_node" > "$p/.release-info"
  fi
  (cd "$p" && find . -mindepth 1 -maxdepth 1 -printf '%P\n' | tar -czf "/work/menubook-$id-built.tar.gz" -T -)
  echo "/work/menubook-$id-built.tar.gz"
}
staging_empty() { [ -z "$(ls -A "$root/.staging")" ]; }
in_order() { # in_order <log> <fixed string>...: each string first appears after the previous one
  local log="$1" last=0 n
  shift
  for s in "$@"; do
    n="$(grep -nF -- "$s" "$log" | head -n 1 | cut -d: -f1)"
    [ -n "$n" ] && [ "$n" -gt "$last" ] || return 1
    last="$n"
  done
}

idp1=20261201-100000-aaaa111
idp2=20261201-110000-bbbb222
p1="$(make_built "$idp1")"
p2="$(make_built "$idp2")"

echo "--- prebuilt --first on an empty tree"
: > "$calls"
run /work/p1 "${rel[@]}" --first "$p1"
expect_rc 0 "prebuilt --first ออกด้วย 0" /work/p1
check "current ชี้ releases/<id จากชื่อแพ็กเกจ>" test "$(readlink "$root/current")" = "releases/$idp1"
check "ไม่รัน npm ci" bash -c "! grep -q '^npm ci' $calls"
check "ไม่รัน next build" bash -c "! grep -q next-invoked $calls && ! grep -q '^build' /work/p1"
check "ไม่รัน rm -rf .next/cache (ขั้นของ source mode)" bash -c "! grep -q 'rm -rf .next/cache' $calls && test -f $root/releases/$idp1/.next/cache/keep"
check "ตรวจ Node ผ่าน mb (node -v)" bash -c "grep -q '^systemd-run .* node -v$' $calls && grep -qx 'node -v' $calls"
check "ลำดับ: check:env, backup, migrate, สลับ, start" in_order "$calls" 'npm run check:env' 'pg_dump' 'npm run migrate' 'systemctl restart menubook'
check "ไม่รัน check:site เมื่อ --first" bash -c "! grep -q 'check:site' $calls"
check "ไฟล์ของแพ็กเกจอยู่ใน release" test -f "$root/releases/$idp1/node_modules/fake-dep/index.js" -a -f "$root/releases/$idp1/.next/BUILD_ID" -a -f "$root/releases/$idp1/.release-info" -a -x "$root/releases/$idp1/node_modules/.bin/next"
check "release มี deploy/ ของตัวเอง" test -f "$root/releases/$idp1/deploy/bin/release.sh"
check "release เป็นของ menubook" test "$(stat -c %U "$root/releases/$idp1/node_modules/fake-dep/index.js")" = menubook
check "โฟลเดอร์ release เป็น menubook 0700" test "$(stat -c %U:%a "$root/releases/$idp1")" = menubook:700
check ".env ใน release เป็น symlink ไป shared/.env" test "$(readlink "$root/releases/$idp1/.env")" = "$root/shared/.env"
check "release ที่สำเร็จมี .release-ok" test -f "$root/releases/$idp1/.release-ok"
check "staging ว่าง" staging_empty
check "ติดตั้ง unit และสคริปต์" test -f "$MENUBOOK_SYSTEMD_DIR/menubook.service" -a -x "$root/bin/mb" -a -x "$root/bin/rollback.sh"
check "ไม่ใช้ไฟล์ที่ถูกแก้ใน release: backup ที่ติดตั้งเหมือนต้นฉบับ" cmp -s /deploy/bin/menubook-backup.sh "$root/bin/menubook-backup.sh"
check "ไม่ใช้ไฟล์ที่ถูกแก้ใน release: mb ที่ติดตั้งเหมือนต้นฉบับ" cmp -s /deploy/bin/mb "$root/bin/mb"
check "ไม่ใช้ไฟล์ที่ถูกแก้ใน release: unit ที่ติดตั้งเหมือนต้นฉบับ" cmp -s /deploy/systemd/menubook.service "$MENUBOOK_SYSTEMD_DIR/menubook.service"
check "สคริปต์ที่ถูกแก้ไม่ถูกรัน" test ! -e /work/tampered-ran
check "release ถูกแก้จริง (การทดสอบมีผล)" grep -q tampered-ran "$root/releases/$idp1/deploy/bin/menubook-backup.sh"

echo "--- prebuilt second release (not --first), over a staging folder left by a killed run"
# release.sh killed with SIGKILL leaves .staging/<id>; a re-run of the same package must not stop at it
mkdir -p "$root/.staging/$idp2/node_modules"
echo stale > "$root/.staging/$idp2/stale-file"
: > "$calls"
run /work/p2 "${rel[@]}" "$p2"
expect_rc 0 "prebuilt release ที่สองออกด้วย 0" /work/p2
check "current ชี้ release ใหม่" test "$(readlink "$root/current")" = "releases/$idp2"
check "ไม่รัน npm ci และ next build" bash -c "! grep -q '^npm ci' $calls && ! grep -q next-invoked $calls"
check "ลำดับ: check:env, backup, migrate, สลับ, start, check:site" in_order "$calls" 'npm run check:env' 'pg_dump' 'npm run migrate' 'systemctl restart menubook' 'npm run check:site -- --base http://127.0.0.1:3000 --legacy /legacy-fake'
check "มี .release-ok" test -f "$root/releases/$idp2/.release-ok"
check "เก็บสอง release" test "$(count)" -eq 2
check "บอก release ก่อนหน้าและคำสั่งย้อนกลับ" bash -c "grep -q 'release ก่อนหน้าที่เก็บไว้: $idp1' /work/p2 && grep -q 'ย้อนกลับด้วย: sudo $root/bin/rollback.sh' /work/p2"
check "staging ว่าง" staging_empty
check "ไฟล์ใน staging ที่ค้างไม่เข้า release" test ! -e "$root/releases/$idp2/stale-file"

echo "--- prebuilt refusals: nothing changes, nothing is left behind"
refuse_case() { # refuse_case <description> <tarball> <message fragment>
  local before_cur before_list
  before_cur="$(cur)"
  before_list="$(ls -A "$root/releases")"
  : > "$calls"
  run /work/pr "${rel[@]}" "$2"
  expect_rc 1 "$1: ออกด้วย 1" /work/pr
  check "$1: บอกเหตุผล" contains /work/pr "$3"
  check "$1: current ไม่เปลี่ยน" test "$(cur)" = "$before_cur"
  check "$1: releases/ เหมือนเดิม" test "$(ls -A "$root/releases")" = "$before_list"
  check "$1: staging ว่าง" staging_empty
  check "$1: ไม่สำรอง ไม่ migrate ไม่ restart" bash -c "! grep -qE 'pg_dump|npm run migrate|systemctl restart' $calls"
  check "$1: ไม่บอกว่าล้มหลังสลับ" bash -c "! grep -q 'ล้มหลังสลับ' /work/pr && grep -q 'ไม่ได้สลับ' /work/pr"
}
echo sentinel > "$root/releases/$idp2/sentinel"
chown menubook:menubook "$root/releases/$idp2/sentinel"
refuse_case "ติดตั้งแพ็กเกจเดิมซ้ำ (release ที่ใช้อยู่)" "$p2" "มี release $idp2 อยู่แล้ว"
check "โฟลเดอร์เดิมและไฟล์ข้างในยังอยู่" test -f "$root/releases/$idp2/sentinel" -a -f "$root/releases/$idp2/.release-ok" -a -f "$root/releases/$idp2/node_modules/fake-dep/index.js"
refuse_case "ติดตั้งแพ็กเกจเดิมซ้ำ (release ก่อนหน้า)" "$p1" "มี release $idp1 อยู่แล้ว"
check "โฟลเดอร์ก่อนหน้ายังอยู่ครบ" test -f "$root/releases/$idp1/.release-ok" -a -f "$root/releases/$idp1/node_modules/fake-dep/index.js"
refuse_case "ไม่มี .release-info" "$(make_built 20261201-120001-ccc0001 no-info)" "ไม่มีไฟล์ .release-info"
refuse_case "id ใน .release-info ไม่ตรงชื่อ" "$(make_built 20261201-120002-ccc0002 bad-id)" "id ใน .release-info"
refuse_case "sha ใน .release-info ไม่ตรงชื่อ" "$(make_built 20261201-120003-ccc0003 bad-sha)" "sha ใน .release-info"
refuse_case "Node ของแพ็กเกจไม่ตรงกับ mb" "$(make_built 20261201-120004-ccc0004 bad-node)" "Node v24.11.0"
echo v26.15.0 > /ctl/node-version
refuse_case "Node ของ mb ไม่ตรงกับแพ็กเกจ" "$(make_built 20261201-120005-ccc0005)" "v26.15.0"
rm -f /ctl/node-version
refuse_case "ไม่มี .next/BUILD_ID" "$(make_built 20261201-120006-ccc0006 no-build-id)" ".next/BUILD_ID"
refuse_case "ไม่มี node_modules/.bin/next" "$(make_built 20261201-120007-ccc0007 no-next)" "node_modules/.bin/next"

echo "--- prebuilt: TERM during migrate"
p_sig="$(make_built 20261201-130000-ddd0001)"
before_cur="$(cur)"
: > "$calls"
touch /ctl/slow-migrate
bash /deploy/bin/release.sh "$p_sig" > /work/psig 2>&1 &
pid=$!
for i in $(seq 1 150); do
  if grep -q migrate-started "$calls"; then break; fi
  sleep 0.2
done
kill -s TERM "$pid" || true
rc=0
wait "$pid" || rc=$?
rm -f /ctl/slow-migrate
lock_free=1
flock -n /run/menubook-release.lock true || lock_free=0
check "TERM: migrate เริ่มก่อนส่งสัญญาณ (การทดสอบมีผล)" test "$i" -lt 150
check "TERM: ออกด้วยรหัสที่ไม่ใช่ 0 (ได้ $rc)" test "$rc" -ne 0
check "TERM: current ยังชี้ที่เดิม" test "$(cur)" = "$before_cur"
check "TERM: ไม่มีโฟลเดอร์ release ที่ทำค้างเหลือ" test "$(count)" -eq 2 -a ! -e "$root/releases/20261201-130000-ddd0001"
check "TERM: staging ว่าง" staging_empty
check "TERM: บอกว่าล้มก่อนสลับและถูกสั่งหยุด" bash -c "grep -q 'ไม่ได้สลับ' /work/psig && grep -q 'ถูกสั่งหยุดกลางคัน' /work/psig"
check "TERM: lock ว่างหลังออก" test "$lock_free" -eq 1

echo "--- prebuilt: a .release-ok inside the package is not trusted"
idk=20261201-140000-eee0001
p_ok="$(make_built "$idk" with-ok)"
echo 503 > /ctl/health-status
run /work/pok "${rel[@]}" "$p_ok"
echo 200 > /ctl/health-status
expect_rc 2 "แพ็กเกจที่มี .release-ok แต่ไม่ผ่าน health: ออกด้วย 2" /work/pok
check "แพ็กเกจมี .release-ok จริง (การทดสอบมีผล)" bash -c "tar -tzf $p_ok | grep -qx .release-ok"
check ".release-ok ที่มากับแพ็กเกจถูกลบ" test ! -e "$root/releases/$idk/.release-ok"
check "ล้มหลังสลับ: บอกคำสั่งย้อนกลับและ release ที่จะกลับไป" contains /work/pok "ย้อนกลับด้วย: sudo $root/bin/rollback.sh (กลับไป release $idp2)"

echo "--- prebuilt: the previous release has no .release-ok"
idn=20261201-150000-fff0001
run /work/pnext "${rel[@]}" "$(make_built "$idn")"
expect_rc 0 "release ต่อจาก release ที่ไม่มี .release-ok ออกด้วย 0" /work/pnext
check "ไม่บอกคำสั่งย้อนกลับ" bash -c "! grep -q 'ย้อนกลับด้วย' /work/pnext"
check "บอกว่าย้อนกลับไป release ก่อนหน้าไม่ได้" contains /work/pnext "release ก่อนหน้า $idk ไม่มี .release-ok"
run /work/prb bash /deploy/bin/rollback.sh
expect_rc 1 "rollback ไม่ย้อนไป release ที่ไม่มี .release-ok ออกด้วย 1" /work/prb
check "rollback: current ไม่เปลี่ยน" test "$(readlink "$root/current")" = "releases/$idn"
check "rollback บอกว่าไม่มี release ที่มี .release-ok" contains /work/prb "ไม่มี release ก่อนหน้าที่มี .release-ok"

echo "--- prebuilt: failure after the switch with no release to go back to"
rm "$root/releases/$idn/.release-ok"
echo 503 > /ctl/health-status
run /work/plast "${rel[@]}" "$(make_built 20261201-160000-aab0001)"
echo 200 > /ctl/health-status
expect_rc 2 "ล้มหลังสลับ ไม่มี release ที่มี .release-ok: ออกด้วย 2" /work/plast
check "ไม่บอกคำสั่งย้อนกลับ" bash -c "! grep -q 'ย้อนกลับด้วย' /work/plast"
check "บอกว่าไม่มี release ให้ย้อนกลับ" contains /work/plast "ไม่มี release อื่นที่มี .release-ok"

check "prebuilt: shared/.env ไม่เปลี่ยน (sha256sum)" test "$env_sum" = "$(sha256sum "$root/shared/.env")"

[ "$fails" -eq 0 ] || { echo "ล้ม $fails รายการ"; exit 1; }
echo "ผ่านทั้งหมด"
