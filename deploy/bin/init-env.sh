#!/usr/bin/env bash
# Creates shared/.env (for the app) and shared/postgres.env (for the database container) when they do not exist.
# Never overwrites an existing file and never prints a secret.
# Usage: init-env.sh   (as root; MENUBOOK_ROOT overrides /srv/menubook, for tests)
set -euo pipefail

root="${MENUBOOK_ROOT:-/srv/menubook}"
shared="$root/shared"

if [ "$(id -u)" -ne 0 ]; then
  echo "ต้องรันเป็น root (ใช้ sudo)" >&2
  exit 1
fi
if ! id menubook > /dev/null 2>&1; then
  echo "ยังไม่มีผู้ใช้ระบบ menubook ให้สร้างก่อน (ดูขั้นตอนติดตั้งครั้งแรก)" >&2
  exit 1
fi

umask 077
# Layout (the boundary between menubook and root): everything root runs or installs from is root-owned and not
# writable by menubook. menubook owns only shared/media, shared/.env, home/ (HOME and npm cache) and release folders.
install -d -m 0755 -o root -g root "$root" "$root/bin" "$root/releases" "$shared" "$shared/errors"
install -d -m 0700 -o root -g root "$root/backups" "$root/.staging"
install -d -m 0755 -o menubook -g menubook "$shared/media"
install -d -m 0700 -o menubook -g menubook "$root/home"

env_file="$shared/.env"
pg_file="$shared/postgres.env"

if [ -e "$env_file" ] && [ ! -e "$pg_file" ]; then
  echo "มี $env_file อยู่แล้วแต่ไม่มี $pg_file จึงสร้างรหัสผ่านที่ตรงกับ .env ไม่ได้ ไม่ได้เปลี่ยนอะไร" >&2
  echo "ให้ตรวจเอง หรือย้าย .env ออกไปแล้วรันใหม่ (จะได้รหัสผ่านใหม่ทั้งสองไฟล์)" >&2
  exit 1
fi

if [ -e "$pg_file" ]; then
  echo "มีไฟล์ postgres.env อยู่แล้ว ไม่เขียนทับ"
  password="$(grep -m1 '^POSTGRES_PASSWORD=' "$pg_file" | cut -d= -f2-)"
else
  password="$(openssl rand -hex 24)"
  printf 'POSTGRES_PASSWORD=%s\n' "$password" > "$pg_file"
  chown root:root "$pg_file"
  chmod 0600 "$pg_file"
  echo "สร้างไฟล์ postgres.env แล้ว"
fi

if [ -e "$env_file" ]; then
  echo "มีไฟล์ .env อยู่แล้ว ไม่เขียนทับ"
else
  if [ -z "$password" ]; then
    echo "อ่านรหัสผ่านจาก postgres.env ไม่ได้ ไม่ได้สร้าง .env" >&2
    exit 1
  fi
  {
    printf 'DATABASE_URL=postgres://menubook:%s@127.0.0.1:5432/menubook_prod\n' "$password"
    printf 'PAYLOAD_SECRET=%s\n' "$(openssl rand -hex 32)"
    printf 'MEDIA_DIR=/srv/menubook/shared/media\n'
    printf 'ALLOWED_ORIGINS=https://menubook.example.com,https://menubook-new.example.com\n'
  } > "$env_file"
  chown menubook:menubook "$env_file"
  chmod 0600 "$env_file"
  echo "สร้างไฟล์ .env แล้ว"
fi
