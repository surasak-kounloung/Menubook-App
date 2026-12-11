#!/usr/bin/env bash
# Runs the Nginx config in Docker against a stub app and check-nginx.sh. Needs Docker only.
# NGINX_IMAGE overrides the Nginx version (default: Debian 11's 1.18).
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
deploy="$(cd "$here/.." && pwd)"
nginx_image="${NGINX_IMAGE:-nginx:1.18}"
stub_image="${STUB_IMAGE:-node:26-bookworm-slim}"
export MSYS_NO_PATHCONV=1 # Git Bash must not rewrite /srv/... arguments for docker.exe

for f in nginx/menubook-app.conf nginx/menubook-new.example.com.conf \
  nginx/menubook.example.com.conf nginx/50x.html; do
  [ -f "$deploy/$f" ] || { echo "ไม่พบ deploy/$f" >&2; exit 1; }
done

# Host paths for -v: Windows style under Git Bash, plain otherwise
hostpath() { (cd "$1" && { pwd -W 2>/dev/null || pwd; }); }

certdir="$(mktemp -d)"
name="mbtest-$$"
# shellcheck disable=SC2329 # invoked by the EXIT trap
cleanup() {
  docker rm -f "$name-nginx" "$name-stub" "$name-pause" > /dev/null 2>&1 || true
  rm -rf "$certdir"
}
trap cleanup EXIT

d="$(hostpath "$deploy")"
c="$(hostpath "$certdir")"
cert=/etc/ssl/menubook.example.com

docker run -d --name "$name-pause" -v "$c:/certs" alpine:3 sleep infinity > /dev/null
docker exec "$name-pause" apk add --no-cache -q curl bash openssl findutils > /dev/null
docker exec "$name-pause" openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=menubook-test' \
  -keyout /certs/cloudflare.key -out /certs/cloudflare.crt 2> /dev/null

docker run -d --name "$name-stub" --network "container:$name-pause" \
  -v "$d/test/upstream-stub.mjs:/stub.mjs:ro" "$stub_image" node /stub.mjs > /dev/null
docker run -d --name "$name-nginx" --network "container:$name-pause" \
  -v "$c/cloudflare.crt:$cert/cloudflare.crt:ro" -v "$c/cloudflare.key:$cert/cloudflare.key:ro" \
  -v "$d/test/fixtures/media:/srv/menubook/shared/media:ro" \
  -v "$d/nginx/50x.html:/srv/menubook/shared/errors/50x.html:ro" \
  -v "$d/nginx/menubook-app.conf:/etc/nginx/snippets/menubook-app.conf:ro" \
  -v "$d/nginx/menubook-new.example.com.conf:/etc/nginx/conf.d/menubook-new.conf:ro" \
  -v "$d/nginx/menubook.example.com.conf:/etc/nginx/conf.d/menubook.conf:ro" \
  "$nginx_image" > /dev/null

# Wait until Nginx and the stub answer
ready=0
for _ in $(seq 1 30); do
  if [ "$(docker exec "$name-pause" curl -sk -o /dev/null -w "%{http_code}" --max-time 2 \
    --resolve menubook-new.example.com:443:127.0.0.1 https://menubook-new.example.com/)" = 200 ]; then
    ready=1
    break
  fi
  sleep 1
done
if [ "$ready" -ne 1 ]; then
  echo "Nginx ไม่ตอบ นี่คือ log:" >&2
  docker logs "$name-nginx" >&2 || true
  exit 1
fi

docker cp "$d/test/check-nginx.sh" "$name-pause:/check-nginx.sh"
media=/srv/menubook/shared/media
docker exec "$name-pause" mkdir -p "$media"
docker cp "$d/test/fixtures/media/." "$name-pause:$media"

status=0
for host in menubook-new.example.com menubook.example.com; do
  docker exec "$name-pause" bash /check-nginx.sh --host "$host" --media-dir "$media" --stub || status=1
done
docker stop "$name-stub" > /dev/null
for host in menubook-new.example.com menubook.example.com; do
  docker exec "$name-pause" bash /check-nginx.sh --host "$host" --media-dir "$media" --expect-down || status=1
done
exit "$status"
