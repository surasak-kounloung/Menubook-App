#!/usr/bin/env bash
# Installs a new release from a git-archive tarball, switches to it and checks it.
# Usage: release.sh [--first] <path>/menubook-<sha7>.tar.gz   (as root)
# Exit 0: done. Exit 1: failed before the switch (the running release was not touched, the half-made release
# folder was removed). Exit 2: failed after the switch (the rollback command is printed).
# Stopped by a hangup (dropped connection), Ctrl+C or TERM: the same cleanup and exit 1 or 2. Only SIGKILL or a power
# loss can leave a half-made release folder behind.
# Env: BUILD_MEMORY_MAX (default 1800M), LEGACY_DIR (default /var/www/menubook.example.com),
#      HEALTH_TIMEOUT (seconds, default 90), MIN_FREE_MB (default 4301 = 4.2 GB).
#      Tests only: MENUBOOK_ROOT, MENUBOOK_SYSTEMD_DIR, MB_CGROUP_FS.
set -euo pipefail

root="${MENUBOOK_ROOT:-/srv/menubook}"
build_memory="${BUILD_MEMORY_MAX:-1800M}"
legacy_dir="${LEGACY_DIR:-/var/www/menubook.example.com}"
health_timeout="${HEALTH_TIMEOUT:-90}"
min_free_mb="${MIN_FREE_MB:-4301}"
systemd_dir="${MENUBOOK_SYSTEMD_DIR:-/etc/systemd/system}"
cgroup_fs="${MB_CGROUP_FS:-/sys/fs/cgroup}"
health_url=http://127.0.0.1:3000/api/users/me

stage='' rel='' id='' prev_id='' step='ตรวจก่อนเริ่ม' switched=0 first=0 dump_path='' build_unit='' build_pid=''

# shellcheck disable=SC2329 # invoked by the EXIT trap
on_exit() {
  local rc=$? removed=''
  # The cleanup must finish: a second signal does not stop it, and a write into a closed pipe (tee gone with a
  # dropped connection) fails instead of killing the shell. Files are cleaned up first, messages come last.
  trap '' HUP INT TERM PIPE
  trap - EXIT
  set +e
  # A build still running (release.sh stopped by a signal) is stopped with its whole scope, so nothing keeps
  # writing into the release folder or holding the lock
  if [ -n "$build_pid" ]; then
    if [ -n "$build_unit" ]; then
      systemctl stop "$build_unit.scope" > /dev/null 2>&1
    fi
    kill "$build_pid" 2> /dev/null
    wait "$build_pid" 2> /dev/null
  fi
  # The root-only staging copy of the tarball is removed on every exit path
  if [ -n "$stage" ] && [ -d "$stage" ]; then
    rm -rf "$stage"
  fi
  if [ "$rc" -eq 0 ]; then
    return 0
  fi
  # A signal handled right after the mv of current: current already points at the new release
  if [ -n "$id" ] && [ "$(readlink "$root/current" 2> /dev/null)" = "releases/$id" ]; then
    switched=1
  fi
  if [ "$switched" -eq 0 ] && [ -n "$rel" ] && [ -d "$rel" ]; then
    rm -rf "$rel"
    removed="$rel"
  fi
  echo >&2
  case "$rc" in
    129 | 130 | 141 | 143) echo "release.sh ถูกสั่งหยุดกลางคัน (รหัส $rc)" >&2 ;;
  esac
  if [ "$switched" -eq 1 ]; then
    echo "ล้มหลังสลับแล้ว (ขั้น: $step) current ชี้ไปที่ release $id แล้ว" >&2
    if [ -n "$prev_id" ]; then
      echo "ย้อนกลับด้วย: sudo $root/bin/rollback.sh" >&2
    else
      echo "นี่เป็น release แรก ไม่มี release ก่อนหน้าให้ย้อนกลับ ดู log: journalctl -u menubook -n 100 --no-pager" >&2
    fi
    echo "ถ้า migration ของ release นี้เปลี่ยนฐานข้อมูลแล้ว ฐานข้อมูลก่อน migrate อยู่ใน dump $dump_path" >&2
    exit 2
  fi
  echo "ล้มก่อนสลับ (ขั้น: $step) ไม่ได้สลับ current และ release ที่ใช้งานอยู่ไม่ถูกแตะ" >&2
  if [ -n "$removed" ]; then
    echo "ลบโฟลเดอร์ release ที่ทำค้าง $removed แล้ว" >&2
  fi
  if [ -n "$dump_path" ]; then
    echo "มี dump ของฐานข้อมูลก่อน migrate: $dump_path (ถ้า migrate ทำงานไปบางส่วน ใช้กู้ได้)" >&2
  fi
  exit 1
}
trap on_exit EXIT
# Without these, bash runs the EXIT trap with $? = 0 when a signal kills it, so nothing would be cleaned up.
# PIPE: with a dropped connection, tee is gone and the next write to it (even bash's own "Hangup" notice about a killed
# command) would kill the shell before the HUP trap runs.
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 141' PIPE
trap 'exit 143' TERM

die() {
  echo "$*" >&2
  exit 1
}

# Everything root runs or installs comes from $stage (extracted by root, never touched by menubook),
# never from $rel, which menubook owns and which npm ci and the app can write to.
mbx() { bash "$stage/deploy/bin/mb" "$@"; }

# put <mode> <src> <dst>: installs when the content differs; sets changed=1 when it did
changed=0
put() {
  if [ ! -f "$3" ] || ! cmp -s "$2" "$3"; then
    install -m "$1" "$2" "$3"
    changed=1
  fi
}

wait_health() {
  local deadline=$((SECONDS + health_timeout)) code
  while :; do
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$health_url" 2> /dev/null || true)"
    if [ "$code" = 200 ]; then
      return 0
    fi
    if [ "$SECONDS" -ge "$deadline" ]; then
      return 1
    fi
    sleep 1
  done
}

# Runs next build in its own scope and samples the scope's anonymous memory every second: "anon" in memory.stat
# is what the build itself holds. memory.current would also count the file cache, which the kernel takes back
# when other processes need it, so an I/O-heavy build would read close to its cap.
build() {
  local start=$SECONDS peak=0 statfile='' cg cur rc=0 mb_peak
  build_unit="menubook-build-$$"
  MB_UNIT="$build_unit" mbx --memory "$build_memory" exec env NODE_OPTIONS="--no-deprecation --max-old-space-size=1536" \
    node_modules/.bin/next build &
  build_pid=$!
  while kill -0 "$build_pid" 2> /dev/null; do
    if [ -z "$statfile" ]; then
      cg="$(systemctl show -p ControlGroup --value "$build_unit.scope" 2> /dev/null || true)"
      if [ -n "$cg" ]; then
        statfile="$cgroup_fs$cg/memory.stat"
      fi
    fi
    if [ -n "$statfile" ]; then
      cur="$(awk '$1 == "anon" {print $2}' "$statfile" 2> /dev/null || true)"
      if [[ "$cur" =~ ^[0-9]+$ ]] && [ "$cur" -gt "$peak" ]; then
        peak="$cur"
      fi
    fi
    sleep 1
  done
  wait "$build_pid" || rc=$?
  build_pid='' build_unit=''
  if [ "$peak" -gt 0 ]; then
    mb_peak="$((peak / 1048576)) MB (ไม่นับ cache ของไฟล์)"
  else
    mb_peak="ไม่ทราบ (อ่าน memory.stat ไม่ได้)"
  fi
  echo "build: $((SECONDS - start)) วินาที หน่วยความจำสูงสุด $mb_peak"
  if [ "$rc" -eq 137 ]; then
    echo "build ถูกระบบฆ่า (รหัส 137) น่าจะหน่วยความจำไม่พอ ห้ามเพิ่ม BUILD_MEMORY_MAX เอง ดู docs/deploy-vm.md ข้อ 4.2" >&2
  fi
  return "$rc"
}

main() {
  if [ "${1:-}" = "--first" ]; then
    first=1
    shift
  fi
  [ $# -eq 1 ] || die "ใช้: release.sh [--first] <path>/menubook-<sha7>.tar.gz"
  local tarball="$1" base sha

  step='ตรวจก่อนเริ่ม'
  [ "$(id -u)" -eq 0 ] || die "ต้องรันเป็น root (ใช้ sudo)"
  [ -f "$tarball" ] || die "ไม่พบไฟล์ $tarball"
  base="$(basename "$tarball")"
  [[ "$base" =~ ^menubook-([0-9a-f]{7})\.tar\.gz$ ]] || die "ชื่อไฟล์ต้องเป็นรูปแบบ menubook-<sha7>.tar.gz (ได้ $base)"
  sha="${BASH_REMATCH[1]}"
  [ -f "$root/shared/.env" ] || die "ไม่พบ $root/shared/.env ให้รัน init-env.sh ก่อน"
  local free_mb
  free_mb="$(df -Pm / | awk 'NR==2 {print $4}')"
  [ "$free_mb" -ge "$min_free_mb" ] || die "ที่ว่างบน / เหลือ ${free_mb} MB ต้องมีอย่างน้อย ${min_free_mb} MB (เพื่อให้เหลือ 3 GB หลัง release ใหม่)"

  exec 9> /run/menubook-release.lock
  flock -n 9 || die "มี release.sh หรือ rollback.sh อีกตัวกำลังทำงานอยู่"

  if [ -L "$root/current" ]; then
    prev_id="$(basename "$(readlink "$root/current")")"
  fi
  id="$(date +%Y%m%d-%H%M%S)-$sha"
  rel="$root/releases/$id"

  step='แตกไฟล์'
  echo "release $id (ก่อนหน้า: ${prev_id:-ไม่มี})"
  # Layout: see init-env.sh. /srv/menubook, releases/, bin/ and shared/ belong to root; only the release folder,
  # shared/media and home/ belong to menubook.
  install -d -m 0755 -o root -g root "$root" "$root/releases" "$root/bin"
  install -d -m 0700 -o root -g root "$root/.staging"
  install -d -m 0700 -o menubook -g menubook "$root/home"
  stage="$root/.staging/$id"
  mkdir -m 0700 "$stage"
  tar -xzf "$tarball" -C "$stage" --no-same-owner
  mkdir "$rel"
  cp -a "$stage/." "$rel/"
  chown -R menubook:menubook "$rel"
  ln -sfn "$root/shared/.env" "$rel/.env"
  chown -h menubook:menubook "$rel/.env"
  export MB_RELEASE_DIR="$rel"

  step='npm ci'
  echo "ติดตั้งแพ็กเกจ (npm ci)"
  mbx --memory 1500M exec npm ci --no-audit --no-fund

  step='build'
  echo "build (จำกัดหน่วยความจำ $build_memory)"
  build
  mbx exec rm -rf .next/cache

  step='check:env'
  mbx exec npm run check:env

  step='สำรองฐานข้อมูล'
  echo "สำรองฐานข้อมูลก่อน migrate"
  # set only once the dump exists (the backup script prints its path on stdout)
  dump_path="$(bash "$stage/deploy/bin/menubook-backup.sh" "pre-$id")"

  step='migrate'
  echo "migrate ฐานข้อมูล"
  mbx exec npm run migrate

  step='สลับ current'
  ln -sfn "releases/$id" "$root/current.tmp"
  mv -T "$root/current.tmp" "$root/current"
  switched=1
  echo "สลับ current ไปที่ $id แล้ว"

  step='ติดตั้งไฟล์ปลายทาง'
  local f units_changed=0
  install -d -m 0755 -o root -g root "$root/shared" "$root/shared/errors"
  for f in "$stage"/deploy/systemd/*; do
    changed=0
    put 0644 "$f" "$systemd_dir/$(basename "$f")"
    if [ "$changed" -eq 1 ]; then
      units_changed=1
    fi
  done
  for f in "$stage"/deploy/bin/* "$stage"/deploy/test/check-*.sh; do
    put 0755 "$f" "$root/bin/$(basename "$f")"
  done
  put 0644 "$stage/deploy/nginx/50x.html" "$root/shared/errors/50x.html"
  if [ "$units_changed" -eq 1 ]; then
    systemctl daemon-reload
  fi

  step='เริ่ม app'
  systemctl enable menubook
  systemctl enable --now menubook-backup.timer
  systemctl restart menubook
  echo "รอให้ app ตอบ 200 ที่ $health_url (สูงสุด $health_timeout วินาที)"
  if ! wait_health; then
    journalctl -u menubook -n 30 --no-pager 2> /dev/null || true
    die "app ไม่ตอบ 200 ภายใน $health_timeout วินาที"
  fi

  if [ "$first" -eq 0 ]; then
    step='check:site'
    mbx run check:site -- --base http://127.0.0.1:3000 --legacy "$legacy_dir"
  fi

  step='ลบ release เก่า'
  local d n
  for d in "$root"/releases/*/; do
    n="$(basename "$d")"
    if [ "$n" != "$id" ] && [ "$n" != "$prev_id" ]; then
      rm -rf "$d"
    fi
  done

  echo
  echo "เสร็จแล้ว: release $id ทำงานอยู่"
  echo "release ก่อนหน้าที่เก็บไว้: ${prev_id:-ไม่มี}"
  echo "dump ก่อน migrate: $dump_path"
  if [ -n "$prev_id" ]; then
    echo "ย้อนกลับด้วย: sudo $root/bin/rollback.sh"
  fi
}

main "$@"
exit 0
