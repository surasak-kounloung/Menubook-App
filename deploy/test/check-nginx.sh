#!/usr/bin/env bash
# Checks the Nginx in front of the menubook app, at 127.0.0.1:443, without DNS or Cloudflare.
# Usage: check-nginx.sh --host <server_name> --media-dir <dir> [--expect-down] [--stub]
# Exit 0 when every check passes, 1 otherwise. Messages are in Thai (shown to the operator).
set -u

host=''
media_dir=''
expect_down=0
stub=0
while [ $# -gt 0 ]; do
  case "$1" in
    --host) host="${2:-}"; shift 2 ;;
    --media-dir) media_dir="${2:-}"; shift 2 ;;
    --expect-down) expect_down=1; shift ;;
    --stub) stub=1; shift ;;
    *) echo "ไม่รู้จักตัวเลือก: $1" >&2; exit 2 ;;
  esac
done
if [ -z "$host" ] || [ -z "$media_dir" ]; then
  echo "ใช้: check-nginx.sh --host <server_name> --media-dir <dir> [--expect-down] [--stub]" >&2
  exit 2
fi
media_dir="${media_dir%/}"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
fails=0
status=''

fail() {
  echo "ไม่ผ่าน: $*"
  fails=$((fails + 1))
}

# req <curl args...> <path>: fills $status, $work/headers and $work/body
req() {
  status="$(curl -sk --resolve "$host:443:127.0.0.1" -A 'menubook-check/1' --max-time 30 \
    -D "$work/headers.raw" -o "$work/body" -w '%{http_code}' "$@")"
  tr -d '\r' < "$work/headers.raw" > "$work/headers"
}

# header <name>: value of the last response header with this name, empty when absent
header() {
  grep -i "^$1:" "$work/headers" | tail -n 1 | sed 's/^[^:]*:[[:space:]]*//'
}

# encode_path <relative path>: percent-encodes every byte except unreserved ones, per segment
encode_path() {
  local LC_ALL=C
  local path="$1" out='' seg i c
  local -a segs
  IFS='/' read -r -a segs <<< "$path"
  for seg in "${segs[@]}"; do
    local enc=''
    for ((i = 0; i < ${#seg}; i++)); do
      c="${seg:i:1}"
      case "$c" in
        [A-Za-z0-9._~-]) enc+="$c" ;;
        *) printf -v code '%d' "'$c"; enc+="$(printf '%%%02X' $((code & 255)))" ;;
      esac
    done
    out+="/$enc"
  done
  printf '%s' "${out#/}"
}

if [ "$expect_down" -eq 1 ]; then
  req "https://$host/"
  [ "$status" = 502 ] || fail "ตอนแอปล่ม GET / ต้องได้ 502 แต่ได้ $status"
  grep -q 'ขออภัย ระบบเมนูขัดข้องชั่วคราว' "$work/body" || fail "หน้า 502 ไม่มีข้อความ 'ขออภัย ระบบเมนูขัดข้องชั่วคราว'"
  header cache-control | grep -qi 'no-store' || fail "หน้า 502 ต้องมี Cache-Control: no-store"
else
  # 1. home page passes the app's headers through
  req "https://$host/"
  [ "$status" = 200 ] || fail "GET / ต้องได้ 200 แต่ได้ $status"
  header cache-control | grep -qi 'no-cache' || fail "GET / ต้องมี Cache-Control: no-cache"
  header x-content-type-options | grep -qi '^nosniff$' || fail "GET / ต้องมี X-Content-Type-Options: nosniff"

  # 2. the app's own 404 is not replaced
  req "https://$host/no-such-page-menubook-check/"
  [ "$status" = 404 ] || fail "หน้าที่ไม่มีต้องได้ 404 แต่ได้ $status"
  if grep -q '<center>nginx' "$work/body"; then
    fail "404 ต้องเป็นของแอป ไม่ใช่ของ Nginx"
  fi

  # 3. every image under the media dir is served with a long cache
  # Same rule as the app route: file, or YYYY/MM/DD/file; no leading dot; jpg, jpeg, png, webp
  accepted='^(([0-9]{4}/(0[1-9]|1[0-2])/(0[1-9]|[12][0-9]|3[01])/)?[^./][^/]*\.([jJ][pP][eE]?[gG]|[pP][nN][gG]|[wW][eE][bB][pP]))$'
  count=0
  declare -A by_ext=()
  while IFS= read -r -d '' file; do
    rel="${file#"$media_dir"/}"
    [[ "$rel" =~ $accepted ]] || continue # not served by design, covered in check 4
    enc="$(encode_path "$rel")"
    req -I "https://$host/media/$enc"
    count=$((count + 1))
    [ "$status" = 200 ] || fail "HEAD /media/$enc ต้องได้ 200 แต่ได้ $status"
    cc="$(header cache-control)"
    [ "$cc" = 'public, max-age=31536000, immutable' ] || fail "Cache-Control ของ /media/$enc เป็น '$cc'"
    ext="${file##*.}"
    ext="${ext,,}"
    by_ext[$ext]+="$enc"$'\n'
  done < <(find "$media_dir" -type f ! -name '.*' \
    \( -iname '*.jpg' -o -iname '*.jpeg' -o -iname '*.png' -o -iname '*.webp' \) -print0)
  for ext in "${!by_ext[@]}"; do
    mapfile -t picks <<< "${by_ext[$ext]%$'\n'}"
    pick="${picks[RANDOM % ${#picks[@]}]}"
    case "$ext" in
      jpg | jpeg) want='image/jpeg' ;;
      png) want='image/png' ;;
      webp) want='image/webp' ;;
    esac
    req "https://$host/media/$pick"
    ct="$(header content-type)"
    [ "$ct" = "$want" ] || fail "GET /media/$pick ต้องได้ Content-Type $want แต่ได้ '$ct'"
  done
  echo "ตรวจไฟล์รูปใน $media_dir แล้ว $count ไฟล์"
  [ "$count" -gt 0 ] || fail "ไม่พบไฟล์รูปใน $media_dir"

  # 4. paths the app route rejects must be 404 at Nginx too
  for p in /media/.menubook-check.webp /media/a/b.webp /media/menubook-check.gif \
    /media/missing-menubook-check.webp /media/2026/13/45/menubook-check.webp \
    /media/2026/12/09/../menubook-check.webp /media/a/b/c/menubook-check.webp \
    /media/2026/12/09/.menubook-check.webp; do
    req --path-as-is "https://$host$p"
    [ "$status" = 404 ] || fail "GET $p ต้องได้ 404 แต่ได้ $status"
  done
  # a missing file's 404 must not be cached for a year
  req "https://$host/media/missing-menubook-check.webp"
  if header cache-control | grep -qi immutable; then
    fail "404 ของรูปที่ไม่มีต้องไม่มี Cache-Control แบบ immutable"
  fi

  # 4b. files that exist but the route refuses must be 404 too (local fixtures only)
  if [ "$stub" -eq 1 ]; then
    for p in /media/2026/12/09/.hidden.webp /media/2026/12/09/skip.gif \
      /media/2026/13/09/bad-month.webp /media/a/two-segment.webp; do
      req --path-as-is "https://$host$p"
      [ "$status" = 404 ] || fail "GET $p เป็นไฟล์ที่มีอยู่จริงแต่ต้องได้ 404 แต่ได้ $status"
    done
  fi

  # 5. upload size limit is 25m: 21 MB passes, 26 MB is refused
  head -c $((21 * 1024 * 1024)) /dev/zero > "$work/upload"
  req -X POST -H 'Content-Type: application/octet-stream' --data-binary "@$work/upload" "https://$host/api/menubook-check"
  [ "$status" != 413 ] || fail "POST 21 MB ต้องไม่ได้ 413"
  head -c $((26 * 1024 * 1024)) /dev/zero > "$work/upload"
  req -X POST -H 'Content-Type: application/octet-stream' --data-binary "@$work/upload" "https://$host/api/menubook-check"
  [ "$status" = 413 ] || fail "POST 26 MB ต้องได้ 413 แต่ได้ $status"

  # 7. the proxy headers the app receives (local stub only)
  if [ "$stub" -eq 1 ]; then
    req "https://$host/__headers"
    tr '[:upper:]' '[:lower:]' < "$work/body" > "$work/body.lower"
    grep -q '"x-forwarded-proto":"https"' "$work/body.lower" || fail "แอปต้องได้ x-forwarded-proto: https"
    grep -q "\"host\":\"$host\"" "$work/body.lower" || fail "แอปต้องได้ host: $host"
    grep -q '"x-forwarded-for"' "$work/body.lower" || fail "แอปต้องได้ x-forwarded-for"
  fi
fi

if [ "$fails" -eq 0 ]; then
  echo "ผ่านทุกข้อ ($host)"
  exit 0
fi
echo "ไม่ผ่าน $fails ข้อ ($host)"
exit 1
