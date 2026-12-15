#!/usr/bin/env bash
# Tests deploy/local/set-domain.sh on a temporary copy of deploy/. Needs bash, sed and grep only.
# Run from anywhere: bash deploy/test/set-domain.test.sh
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
deploy="$(cd "$here/.." && pwd)"
script="$deploy/local/set-domain.sh"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
fails=0
check() { # check <label> <command...>
  local label="$1"
  shift
  if "$@"; then echo "ผ่าน: $label"; else echo "ไม่ผ่าน: $label"; fails=$((fails + 1)); fi
}
refuses() { ! bash "$script" "$@" > /dev/null 2>&1; }
fresh() {
  rm -rf "$tmp/deploy"
  cp -R "$deploy" "$tmp/deploy"
}

fresh
bash "$script" "$tmp/deploy" clinic.test
left() { grep -rnE 'menubook(-new|-old)?\.example\.com' "$tmp/deploy"; }
no_left() { ! left; }
check "ไม่เหลือโดเมนตัวอย่างในเนื้อไฟล์" no_left
for h in menubook menubook-new; do
  check "มี nginx/$h.clinic.test.conf" test -f "$tmp/deploy/nginx/$h.clinic.test.conf"
  check "ไม่มี nginx/$h.example.com.conf" test ! -e "$tmp/deploy/nginx/$h.example.com.conf"
  check "server_name ของ $h" grep -q "server_name $h.clinic.test;" "$tmp/deploy/nginx/$h.clinic.test.conf"
done
check "cert ของโดเมนทดสอบยังเป็นของโดเมนหลัก" \
  grep -q 'ssl_certificate /etc/ssl/menubook.clinic.test/cloudflare.crt;' "$tmp/deploy/nginx/menubook-new.clinic.test.conf"
check "ALLOWED_ORIGINS ใน init-env.sh" \
  grep -qF 'ALLOWED_ORIGINS=https://menubook.clinic.test,https://menubook-new.clinic.test' "$tmp/deploy/bin/init-env.sh"
for s in release rollback; do
  check "LEGACY_DIR ใน $s.sh" grep -qF '/var/www/menubook-old.clinic.test' "$tmp/deploy/bin/$s.sh"
done
check "อีเมลตัวอย่างไม่ถูกเปลี่ยน" grep -q 'rehearsal@example\.com' "$tmp/deploy/test/prebuilt.test.sh"

fresh
check "ปฏิเสธโดเมนตัวอย่าง" refuses "$tmp/deploy" example.com
check "ปฏิเสธค่าว่าง" refuses "$tmp/deploy" ''
check "ปฏิเสธ URL" refuses "$tmp/deploy" https://clinic.test
check "ปฏิเสธอักขระพิเศษ" refuses "$tmp/deploy" 'clinic.test/|x'
check "ปฏิเสธชื่อที่มี menubook นำหน้า" refuses "$tmp/deploy" menubook.clinic.test
check "เมื่อปฏิเสธ ไฟล์ไม่ถูกแก้" diff -r "$deploy" "$tmp/deploy"

if [ "$fails" -ne 0 ]; then
  echo "ล้ม $fails รายการ"
  exit 1
fi
echo "ผ่านทั้งหมด"
