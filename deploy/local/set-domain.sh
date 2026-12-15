#!/usr/bin/env bash
# The repository names no real domain: deploy/ says menubook.example.com (the App), menubook-new.example.com (the
# test name) and menubook-old.example.com (the old static site, its folder under /var/www). This puts the
# real domain into a copy of deploy/ (file contents and the names of the Nginx files). build-release.sh runs it on
# the copy inside the package, never on the working tree.
# Usage: bash set-domain.sh <copy of deploy/> <domain without menubook.>, e.g. set-domain.sh /tmp/x/deploy clinic.test
# Exit 1 without touching a file when the domain is missing, malformed or still example.com.
set -euo pipefail

dir="${1:-}" domain="${2:-}"
[ -d "$dir/nginx" ] || { echo "ไม่พบโฟลเดอร์ nginx ใน $dir" >&2; exit 1; }
if ! [[ "$domain" =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || [[ "$domain" = example.com || "$domain" = menubook* ]]; then
  echo "โดเมนใช้ไม่ได้: \"$domain\" ต้องเป็นโดเมนจริงตัวพิมพ์เล็ก ไม่มี https:// และไม่มี menubook. นำหน้า" >&2
  exit 1
fi

sample='menubook(-new|-old)?\.example\.com'
grep -rlE "$sample" "$dir" | while IFS= read -r file; do
  sed -i -E "s/(menubook(-new|-old)?)\.example\.com/\1.$domain/g" "$file"
done
for host in menubook menubook-new; do
  mv "$dir/nginx/$host.example.com.conf" "$dir/nginx/$host.$domain.conf"
done
if grep -rnE "$sample" "$dir"; then
  echo "ยังมีโดเมนตัวอย่างเหลืออยู่ใน $dir" >&2
  exit 1
fi
