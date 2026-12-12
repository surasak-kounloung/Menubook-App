#!/usr/bin/env bash
# Tests deploy/bin/init-env.sh in a debian:bookworm-slim container. Needs Docker only.
# Run on the dev machine: bash deploy/test/init-env.test.sh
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
    bash /deploy/test/init-env.test.sh
fi

fails=0
ok() { echo "ผ่าน: $1"; }
bad() { echo "ไม่ผ่าน: $1"; fails=$((fails + 1)); }
check() { # check <description> <command...>
  local d="$1"; shift
  if "$@" > /dev/null 2>&1; then ok "$d"; else bad "$d"; fi
}

root="$(mktemp -d)"
export MENUBOOK_ROOT="$root"
shared="$root/shared"

bash /deploy/bin/init-env.sh > /tmp/out1 2>&1 || { bad "รันครั้งแรกล้ม"; cat /tmp/out1; }
check "(ก) .env มีสิทธิ์ 0600" test "$(stat -c %a "$shared/.env")" = 600
check "(ก) postgres.env มีสิทธิ์ 0600" test "$(stat -c %a "$shared/postgres.env")" = 600
check "(ก) .env เป็นของ menubook" test "$(stat -c %U "$shared/.env")" = menubook
check "(ก) postgres.env เป็นของ root" test "$(stat -c %U "$shared/postgres.env")" = root

for d in "" /bin /releases /shared /shared/errors; do
  check "โฟลเดอร์ $root$d เป็นของ root 0755" test "$(stat -c %U:%a "$root$d")" = root:755
done
check "backups และ .staging เป็นของ root 0700" test "$(stat -c %U:%a "$root/backups" "$root/.staging" | sort -u)" = root:700
check "home เป็นของ menubook 0700" test "$(stat -c %U:%a "$root/home")" = menubook:700
check "shared/media เป็นของ menubook 0755" test "$(stat -c %U:%a "$shared/media")" = menubook:755

val() { grep -m1 "^$2=" "$1" | cut -d= -f2-; } # val <file> <key>
pw="$(val "$shared/postgres.env" POSTGRES_PASSWORD)"
check "(ข) รหัสผ่านฐานข้อมูลยาว 48 ตัว hex" bash -c "[[ '$pw' =~ ^[0-9a-f]{48}$ ]]"
check "(ข) DATABASE_URL ตรงกับ POSTGRES_PASSWORD" \
  test "$(val "$shared/.env" DATABASE_URL)" = "postgres://menubook:$pw@127.0.0.1:5432/menubook_prod"
secret="$(val "$shared/.env" PAYLOAD_SECRET)"
check "(ค) PAYLOAD_SECRET ยาว 64 ตัว hex" bash -c "[[ '$secret' =~ ^[0-9a-f]{64}$ ]]"
check "(ง) MEDIA_DIR" test "$(val "$shared/.env" MEDIA_DIR)" = /srv/menubook/shared/media
check "(ง) ALLOWED_ORIGINS" test "$(val "$shared/.env" ALLOWED_ORIGINS)" = \
  "https://menubook.example.com,https://menubook-new.example.com"

before="$(sha256sum "$shared/.env" "$shared/postgres.env")"
env_sum="$(sha256sum < "$shared/.env")"
bash /deploy/bin/init-env.sh > /tmp/out2 2>&1 || { bad "รันครั้งที่สองล้ม"; cat /tmp/out2; }
check "(จ) รันซ้ำแล้วไฟล์ไม่เปลี่ยน" test "$before" = "$(sha256sum "$shared/.env" "$shared/postgres.env")"

for s in "$pw" "$secret"; do
  if grep -qF "$s" /tmp/out1 /tmp/out2; then bad "(ฉ) output มีค่าลับ"; else ok "(ฉ) output ไม่มีค่าลับ"; fi
done
check "(ฉ) output บอกชื่อไฟล์ที่สร้าง" grep -q '\.env' /tmp/out1

# .env present, postgres.env missing: must refuse rather than invent a different password
rm "$shared/postgres.env"
if bash /deploy/bin/init-env.sh > /tmp/out3 2>&1; then bad "ต้องปฏิเสธเมื่อมี .env แต่ไม่มี postgres.env"; else ok "ปฏิเสธเมื่อมี .env แต่ไม่มี postgres.env"; fi
check "ไม่เขียนทับ .env ในกรณีนั้น" test "$(sha256sum < "$shared/.env")" = "$env_sum"

[ "$fails" -eq 0 ] || { echo "ล้ม $fails รายการ"; exit 1; }
echo "ผ่านทั้งหมด"
