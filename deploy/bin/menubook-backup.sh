#!/usr/bin/env bash
# Dumps the menubook_prod database into backups/db/ and prints the path of the dump (only that, on stdout).
# Usage: menubook-backup.sh [<label>]   (as root; MENUBOOK_ROOT overrides /srv/menubook, for tests)
# Exit 0 only when the dump was written and passed pg_restore --list. Keeps 14 days.
set -euo pipefail

root="${MENUBOOK_ROOT:-/srv/menubook}"
label="${1:-}"
if [ -n "$label" ] && ! [[ "$label" =~ ^[A-Za-z0-9._-]+$ ]]; then
  echo "ชื่อ label ใช้ได้เฉพาะ A-Z a-z 0-9 . _ -" >&2
  exit 2
fi

dir="$root/backups/db"
umask 077
install -d -m 0700 "$root/backups" "$dir"

name="menubook_prod-$(date +%Y%m%d-%H%M)${label:+-$label}.dump"
final="$dir/$name"
tmp="$dir/.$name.tmp"
# shellcheck disable=SC2329 # invoked by the EXIT trap
cleanup() { rm -f "$tmp"; }
trap cleanup EXIT

if ! docker exec menubook-db pg_dump -U menubook -Fc menubook_prod > "$tmp"; then
  echo "สำรองฐานข้อมูลไม่สำเร็จ (pg_dump ล้ม) ตรวจว่า container menubook-db ทำงานอยู่: docker ps" >&2
  exit 1
fi
if ! docker exec -i menubook-db pg_restore --list < "$tmp" > /dev/null; then
  echo "ไฟล์ dump ที่ได้อ่านไม่ได้ (pg_restore --list ล้ม) ไม่ได้เก็บไฟล์นี้" >&2
  exit 1
fi
mv "$tmp" "$final"

# Only files named like our dumps and older than 14 days
find "$dir" -maxdepth 1 -type f -name 'menubook_prod-[0-9]*.dump' -mtime +14 -delete

echo "สำรองฐานข้อมูลแล้ว: $final" >&2
echo "$final"
