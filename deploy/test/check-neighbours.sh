#!/usr/bin/env bash
# Records and compares the HTTP status of the other sites on this VM (everything except menubook*),
# so a change we make can be shown not to have affected them. Requests go to this machine's Nginx only.
# Usage: check-neighbours.sh save <file>
#        check-neighbours.sh compare <file>   (prints the sites whose status changed, exit 1)
# Env:   NGINX_SITES_DIR (default /etc/nginx/sites-enabled)
set -euo pipefail

sites_dir="${NGINX_SITES_DIR:-/etc/nginx/sites-enabled}"

usage() {
  echo "ใช้: check-neighbours.sh save <ไฟล์>  หรือ  check-neighbours.sh compare <ไฟล์>" >&2
  exit 2
}
[ $# -eq 2 ] || usage
mode="$1"
file="$2"

# Names from server_name lines, without menubook*, wildcards, regexes and the catch-all _
names() {
  cat "$sites_dir"/* 2> /dev/null | sed 's/#.*//' | grep -E '^[[:space:]]*server_name[[:space:]]' |
    sed -E 's/^[[:space:]]*server_name[[:space:]]+//; s/;.*//' | tr -s ' \t' '\n' |
    grep -Ev '^$|^_$|^menubook|[*~]' | sort -u || true
}

# snapshot: one "<name> <status>" line per name; 000 when the request failed
snapshot() {
  local n code
  while IFS= read -r n; do
    code="$(curl -s -o /dev/null -w '%{http_code}' --resolve "$n:443:127.0.0.1" -k -A 'menubook-check/1' \
      --max-time 20 "https://$n/" 2> /dev/null || true)"
    echo "$n ${code:-000}"
  done < <(names)
}

case "$mode" in
  save)
    snapshot > "$file"
    echo "บันทึกสถานะเว็บอื่น $(wc -l < "$file") เว็บ ลงใน $file"
    ;;
  compare)
    [ -f "$file" ] || { echo "ไม่พบไฟล์ $file (ต้องรัน save ก่อน)" >&2; exit 2; }
    now="$(mktemp)"
    trap 'rm -f "$now"' EXIT
    snapshot > "$now"
    changed=0
    while read -r n old; do
      new="$(grep -m1 "^$n " "$now" | cut -d' ' -f2 || true)"
      if [ "${new:-}" != "$old" ]; then
        echo "สถานะเปลี่ยน: $n เดิม $old ตอนนี้ ${new:-หายไป}"
        changed=1
      fi
    done < "$file"
    while read -r n _; do
      grep -q "^$n " "$file" || { echo "มีเว็บเพิ่ม: $n"; changed=1; }
    done < "$now"
    if [ "$changed" -eq 1 ]; then
      exit 1
    fi
    echo "สถานะเว็บอื่นเหมือนเดิมทุกเว็บ"
    ;;
  *) usage ;;
esac
