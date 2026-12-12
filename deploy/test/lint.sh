#!/usr/bin/env bash
# Lints deploy/: shellcheck on every script (bin/, test/, local/), docker compose config on the postgres compose
# file, and no CRLF in any text file (index and working tree). Needs Docker and git.
# Run on the dev machine from anywhere: bash deploy/test/lint.sh
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
deploy="$(cd "$here/.." && pwd)"
repo="$(cd "$deploy/.." && pwd)"
export MSYS_NO_PATHCONV=1 # Git Bash must not rewrite /srv/... arguments for docker.exe
hostpath() { (cd "$1" && { pwd -W 2> /dev/null || pwd; }); }
d="$(hostpath "$deploy")"
fails=0

echo "--- shellcheck"
scripts=()
for f in "$deploy"/bin/* "$deploy"/test/*.sh "$deploy"/local/*.sh; do scripts+=("deploy/${f#"$deploy"/}"); done
if docker run --rm -v "$d:/mnt/deploy:ro" -w /mnt koalaman/shellcheck:stable "${scripts[@]}"; then
  echo "ผ่าน: shellcheck"
else
  echo "ไม่ผ่าน: shellcheck"
  fails=$((fails + 1))
fi

echo "--- docker compose config"
# env_file is the absolute VM path, so run compose in a container that has a temporary postgres.env there
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
echo 'POSTGRES_PASSWORD=lint-only' > "$tmp/postgres.env"
t="$(hostpath "$tmp")"
if docker run --rm -v "$d/postgres/compose.yml:/c/compose.yml:ro" \
  -v "$t/postgres.env:/srv/menubook/shared/postgres.env:ro" docker:cli docker compose -f /c/compose.yml config -q; then
  echo "ผ่าน: compose config"
else
  echo "ไม่ผ่าน: compose config"
  fails=$((fails + 1))
fi

echo "--- line endings"
bad="$(cd "$repo" && git ls-files --eol -c -o --exclude-standard deploy | grep -E '(i|w)/(crlf|mixed)' || true)"
if [ -z "$bad" ]; then
  echo "ผ่าน: ไม่มี CRLF"
else
  echo "ไม่ผ่าน: มีไฟล์ CRLF"
  echo "$bad"
  fails=$((fails + 1))
fi

if [ "$fails" -ne 0 ]; then
  echo "lint ล้ม $fails รายการ"
  exit 1
fi
echo "lint ผ่านทั้งหมด"
