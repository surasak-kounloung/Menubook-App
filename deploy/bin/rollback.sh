#!/usr/bin/env bash
# Points current back at the previous release, restarts the app and checks it.
# Usage: rollback.sh   (as root)
# Exit 0: done. Exit 1: nothing was changed. Exit 2: current was switched but the app or check:site failed.
# The database is NOT rolled back; the dump pre-<id> of the release being left is named at the end.
# Env: LEGACY_DIR, HEALTH_TIMEOUT (seconds, default 90). Tests only: MENUBOOK_ROOT.
set -euo pipefail

root="${MENUBOOK_ROOT:-/srv/menubook}"
legacy_dir="${LEGACY_DIR:-/var/www/menubook-old.example.com}"
health_timeout="${HEALTH_TIMEOUT:-90}"
health_url=http://127.0.0.1:3000/api/users/me

die() {
  echo "$*" >&2
  exit 1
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

[ "$(id -u)" -eq 0 ] || die "ต้องรันเป็น root (ใช้ sudo)"
[ -L "$root/current" ] || die "ไม่พบ $root/current ไม่มีอะไรให้ย้อน"
exec 9> /run/menubook-release.lock
flock -n 9 || die "มี release.sh หรือ rollback.sh อีกตัวกำลังทำงานอยู่"

cur_id="$(basename "$(readlink "$root/current")")"
# The newest other release that release.sh completed up to a 200 from the health check (.release-ok). A folder
# that a killed release.sh left half-made has none; .next/BUILD_ID would not prove it (a prebuilt package always
# carries one, and next build writes it before the build finishes). The glob is sorted, and release names start
# with their date and time.
prev_id=''
for d in "$root"/releases/*/; do
  n="$(basename "$d")"
  if [ "$n" != "$cur_id" ] && [ -f "$d.release-ok" ]; then
    prev_id="$n"
  fi
done
[ -n "$prev_id" ] || die "ไม่มี release ก่อนหน้าที่มี .release-ok (เคยตอบ 200) เก็บไว้ ย้อนกลับไม่ได้ ไม่ได้เปลี่ยนอะไร"

ln -sfn "releases/$prev_id" "$root/current.tmp"
mv -T "$root/current.tmp" "$root/current"
echo "สลับ current จาก $cur_id ไปที่ $prev_id แล้ว"

dump="$(find "$root/backups/db" -maxdepth 1 -name "menubook_prod-*-pre-$cur_id.dump" 2> /dev/null | sort | tail -n 1 || true)"

after_switch_failed() {
  echo "$1" >&2
  echo "current ชี้ไปที่ release $prev_id แล้ว ดู log: journalctl -u menubook -n 100 --no-pager" >&2
  exit 2
}

systemctl restart menubook || after_switch_failed "สั่ง restart menubook ไม่สำเร็จ"
echo "รอให้ app ตอบ 200 ที่ $health_url (สูงสุด $health_timeout วินาที)"
wait_health || after_switch_failed "app ไม่ตอบ 200 ภายใน $health_timeout วินาที หลังย้อนกลับ"

export MB_RELEASE_DIR="$root/current"
bash "$root/bin/mb" run check:site -- --base http://127.0.0.1:3000 --legacy "$legacy_dir" ||
  after_switch_failed "check:site ไม่ผ่านหลังย้อนกลับ"

echo
echo "ย้อนกลับไป release $prev_id เรียบร้อย"
echo "คำเตือน: ฐานข้อมูลไม่ถูกย้อน ถ้า release $cur_id มี migration ที่เปลี่ยนโครงสร้างตาราง release $prev_id อาจใช้ไม่ได้"
echo "ถ้าต้องกู้ฐานข้อมูล ใช้ dump ชื่อ pre-$cur_id ตามหัวข้อกู้ฐานข้อมูลใน README"
if [ -n "$dump" ]; then
  echo "ไฟล์ dump: $dump"
else
  echo "ไม่พบไฟล์ dump pre-$cur_id ใน $root/backups/db/ (อาจถูกลบเพราะเก่ากว่า 14 วัน)"
fi
