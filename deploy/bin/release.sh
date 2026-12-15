#!/usr/bin/env bash
# Installs a new release, switches to it and checks it. The file name picks the mode:
#   menubook-<sha7>.tar.gz                           source mode: a git-archive tarball, installed (npm ci) and
#                                                    built (next build) on this machine; id = <now>-<sha7>
#   menubook-<yyyymmdd>-<HHMMSS>-<sha7>-built.tar.gz prebuilt mode: a release built elsewhere by
#                                                    deploy/local/build-release.sh at this machine's release path;
#                                                    id = the name's <yyyymmdd>-<HHMMSS>-<sha7>; no npm ci, no build
# Prebuilt mode refuses (exit 1, nothing changed) a package whose release folder already exists, whose
# .release-info does not match its name or the Node that mb runs, or that lacks .next/BUILD_ID or
# node_modules/.bin/next.
# Usage: release.sh [--first] <path>/<package>   (as root)
# Exit 0: done. Exit 1: failed before the switch (the running release was not touched, the half-made release
# folder was removed). Exit 2: failed after the switch (the rollback command is printed when there is a release
# with .release-ok to go back to).
# Stopped by a hangup (dropped connection), Ctrl+C or TERM: the same cleanup and exit 1 or 2. Only SIGKILL or a power
# loss can leave a half-made release folder behind (and a staging folder, which a re-run of the same id replaces).
# A release that answered the health check gets a .release-ok marker; rollback.sh only goes back to those.
# Env: BUILD_MEMORY_MAX (source mode, default 1800M), LEGACY_DIR (default /var/www/menubook-old.example.com),
#      HEALTH_TIMEOUT (seconds, default 90), MIN_FREE_MB (default 4301 = 4.2 GB).
#      Tests only: MENUBOOK_ROOT, MENUBOOK_SYSTEMD_DIR, MB_CGROUP_FS.
set -euo pipefail

root="${MENUBOOK_ROOT:-/srv/menubook}"
build_memory="${BUILD_MEMORY_MAX:-1800M}"
legacy_dir="${LEGACY_DIR:-/var/www/menubook-old.example.com}"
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
    local target
    target="$(rollback_target)"
    if [ -z "$prev_id" ]; then
      echo "นี่เป็น release แรก ไม่มี release ก่อนหน้าให้ย้อนกลับ ดู log: journalctl -u menubook -n 100 --no-pager" >&2
    elif [ -n "$target" ]; then
      echo "ย้อนกลับด้วย: sudo $root/bin/rollback.sh (กลับไป release $target)" >&2
    else
      echo "ไม่มี release อื่นที่มี .release-ok (เคยตอบ 200) rollback.sh จึงย้อนกลับไม่ได้ ดู log: journalctl -u menubook -n 100 --no-pager" >&2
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

# The release rollback.sh would go back to, by its own rule: the newest release other than $id with .release-ok
rollback_target() {
  local d n target=''
  for d in "$root"/releases/*/; do
    n="$(basename "$d")"
    if [ "$n" != "$id" ] && [ -f "$d.release-ok" ]; then
      target="$n"
    fi
  done
  echo "$target"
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

# Prebuilt mode: checks the package extracted in $stage against its name and this machine. Nothing outside
# $stage has been touched yet.
check_package() {
  local info="$stage/.release-info" info_id info_sha info_node info_built node_here f
  [ -f "$info" ] || die "แพ็กเกจไม่มีไฟล์ .release-info จึงไม่ใช่แพ็กเกจจาก deploy/local/build-release.sh ให้ทำแพ็กเกจใหม่"
  info_id="$(sed -n 's/^id=//p' "$info" | head -n 1)"
  info_sha="$(sed -n 's/^sha=//p' "$info" | head -n 1)"
  info_node="$(sed -n 's/^node=//p' "$info" | head -n 1)"
  info_built="$(sed -n 's/^built=//p' "$info" | head -n 1)"
  [ "$info_id" = "$id" ] ||
    die "id ใน .release-info ($info_id) ไม่ตรงกับชื่อไฟล์ ($id) ห้ามเปลี่ยนชื่อไฟล์แพ็กเกจ ใช้ชื่อเดิมที่ build-release.sh ตั้ง"
  [[ "$info_sha" == "$sha"* ]] ||
    die "sha ใน .release-info ($info_sha) ไม่ตรงกับ sha ในชื่อไฟล์ ($sha) ห้ามเปลี่ยนชื่อไฟล์แพ็กเกจ ใช้ชื่อเดิมที่ build-release.sh ตั้ง"
  # The package must have been built with the Node that runs it here (mb and menubook.service use the same one).
  # home/ is menubook's own folder: the release folder does not exist yet.
  node_here="$(MB_RELEASE_DIR="$root/home" mbx exec node -v)" ||
    die "เรียก node ผ่าน mb ไม่ได้ ตรวจว่าติดตั้ง Node ที่ /opt/node/v26.14.0 แล้ว (docs/deploy-vm.md ข้อ 3.3)"
  [ "$info_node" = "$node_here" ] ||
    die "แพ็กเกจ build ด้วย Node $info_node แต่ mb บนเครื่องนี้ใช้ Node $node_here ต้องเป็นรุ่นเดียวกัน หยุดและติดต่อผู้พัฒนา"
  for f in .next/BUILD_ID node_modules/.bin/next; do
    [ -e "$stage/$f" ] || die "แพ็กเกจไม่ครบ: ไม่มี $f ให้ทำแพ็กเกจใหม่ด้วย deploy/local/build-release.sh"
  done
  echo "ตรวจแพ็กเกจแล้ว: commit $info_sha build เมื่อ $info_built ด้วย Node $info_node (ไม่ต้อง npm ci และ build บนเครื่องนี้)"
}

main() {
  if [ "${1:-}" = "--first" ]; then
    first=1
    shift
  fi
  [ $# -eq 1 ] || die "ใช้: release.sh [--first] <path>/menubook-<sha7>.tar.gz หรือ <path>/menubook-<yyyymmdd>-<HHMMSS>-<sha7>-built.tar.gz"
  local tarball="$1" base sha mode new_id=''

  step='ตรวจก่อนเริ่ม'
  [ "$(id -u)" -eq 0 ] || die "ต้องรันเป็น root (ใช้ sudo)"
  [ -f "$tarball" ] || die "ไม่พบไฟล์ $tarball"
  base="$(basename "$tarball")"
  if [[ "$base" =~ ^menubook-([0-9a-f]{7})\.tar\.gz$ ]]; then
    mode=source sha="${BASH_REMATCH[1]}"
  elif [[ "$base" =~ ^menubook-([0-9]{8}-[0-9]{6}-([0-9a-f]{7}))-built\.tar\.gz$ ]]; then
    mode=prebuilt new_id="${BASH_REMATCH[1]}" sha="${BASH_REMATCH[2]}"
  else
    die "ชื่อไฟล์ต้องเป็นรูปแบบ menubook-<sha7>.tar.gz หรือ menubook-<yyyymmdd>-<HHMMSS>-<sha7>-built.tar.gz (ได้ $base)"
  fi
  [ -f "$root/shared/.env" ] || die "ไม่พบ $root/shared/.env ให้รัน init-env.sh ก่อน"
  local free_mb
  free_mb="$(df -Pm / | awk 'NR==2 {print $4}')"
  [ "$free_mb" -ge "$min_free_mb" ] || die "ที่ว่างบน / เหลือ ${free_mb} MB ต้องมีอย่างน้อย ${min_free_mb} MB (เพื่อให้เหลือ 3 GB หลัง release ใหม่)"

  exec 9> /run/menubook-release.lock
  flock -n 9 || die "มี release.sh หรือ rollback.sh อีกตัวกำลังทำงานอยู่"

  if [ -L "$root/current" ]; then
    prev_id="$(basename "$(readlink "$root/current")")"
  fi
  if [ "$mode" = prebuilt ]; then
    # Checked before id and rel are set: on a failure on_exit removes $rel (and reads current against $id), and
    # this folder is not one this run made
    if [ -e "$root/releases/$new_id" ] || [ -L "$root/releases/$new_id" ]; then
      die "มี release $new_id อยู่แล้วใน $root/releases (แพ็กเกจนี้เคยติดตั้งแล้ว) ไม่ได้เปลี่ยนอะไร ถ้าต้องการติดตั้งซ้ำ ให้ทำแพ็กเกจใหม่ (build ใหม่ได้ id ใหม่)"
    fi
  else
    new_id="$(date +%Y%m%d-%H%M%S)-$sha"
  fi
  id="$new_id"
  rel="$root/releases/$id"

  step='แตกไฟล์'
  echo "release $id (ก่อนหน้า: ${prev_id:-ไม่มี})"
  # Layout: see init-env.sh. /srv/menubook, releases/, bin/ and shared/ belong to root; only the release folder,
  # shared/media and home/ belong to menubook.
  install -d -m 0755 -o root -g root "$root" "$root/releases" "$root/bin"
  install -d -m 0700 -o root -g root "$root/.staging"
  install -d -m 0700 -o menubook -g menubook "$root/home"
  stage="$root/.staging/$id"
  # A folder of the same id left by a release.sh killed with SIGKILL (a re-run of the same package); the lock is
  # ours, so no other run uses it
  rm -rf "$stage"
  mkdir -m 0700 "$stage"
  tar -xzf "$tarball" -C "$stage" --no-same-owner
  # Only this script writes the marker that rollback.sh trusts
  rm -f "$stage/.release-ok"
  if [ "$mode" = prebuilt ]; then
    step='ตรวจแพ็กเกจ'
    check_package
    step='แตกไฟล์'
    # One unpacked copy, not two: everything but deploy/ moves (same filesystem) into the release folder.
    # deploy/, which root runs and installs from, stays in the root-only staging folder; the release gets a copy.
    mkdir -m 0700 "$rel"
    find "$stage" -mindepth 1 -maxdepth 1 ! -name deploy -exec mv -t "$rel" -- {} +
    cp -a "$stage/deploy" "$rel/deploy"
  else
    mkdir "$rel"
    cp -a "$stage/." "$rel/"
  fi
  chown -R menubook:menubook "$rel"
  ln -sfn "$root/shared/.env" "$rel/.env"
  chown -h menubook:menubook "$rel/.env"
  export MB_RELEASE_DIR="$rel"

  if [ "$mode" = source ]; then
    step='npm ci'
    echo "ติดตั้งแพ็กเกจ (npm ci)"
    mbx --memory 1500M exec npm ci --no-audit --no-fund

    step='build'
    echo "build (จำกัดหน่วยความจำ $build_memory)"
    build
    mbx exec rm -rf .next/cache
  fi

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
  # rollback.sh only goes back to a release that got this far. Written as menubook: the release folder is
  # menubook's, and root never writes into it once the app runs there.
  mbx exec touch .release-ok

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
  if [ -n "$(rollback_target)" ]; then
    echo "ย้อนกลับด้วย: sudo $root/bin/rollback.sh"
  elif [ -n "$prev_id" ]; then
    echo "release ก่อนหน้า $prev_id ไม่มี .release-ok (ไม่เคยตอบ 200) rollback.sh จึงย้อนกลับไปไม่ได้"
  fi
}

main "$@"
exit 0
