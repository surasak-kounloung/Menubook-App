#!/usr/bin/env bash
# Runs on the developer's Windows machine in Git Bash, with Docker Desktop running. Never on the VM.
# Builds the committed HEAD into a release that release.sh installs without npm ci or next build (prebuilt mode):
# in a throwaway debian:bullseye container (the VM's glibc), at the exact folder the release runs from on the VM
# (/srv/menubook/releases/<id>), because the config derives paths from import.meta.url and the bundler may
# inline them.
# Usage: bash deploy/local/build-release.sh   (from anywhere in the repo)
# Needs deploy/local/site.env (git-ignored, copied from site.env.example): the real domain, which the repository does
# not name. set-domain.sh writes it into the package's deploy/.
# Output: .tmp/menubook-<id>-built.tar.gz and .tmp/menubook-<id>-built.tar.gz.sha256, id = <yyyymmdd>-<HHMMSS>-<sha7>
# (this machine's clock). Node and the npm cache are kept in .tmp/build-cache/ for later runs.
# Exit 0: done. Exit 1: refused or failed; on a failure or a signal the container is removed and no partial
# package is left in .tmp/.
set -euo pipefail

node_version=v26.14.0
node_tar="node-$node_version-linux-x64.tar.gz"
node_url="https://nodejs.org/dist/$node_version"
image=debian:bullseye

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")" && git rev-parse --show-toplevel)"
cd "$repo"
export MSYS_NO_PATHCONV=1 # Git Bash must not rewrite /srv/... arguments for docker.exe
hostpath() { (cd "$1" && { pwd -W 2> /dev/null || pwd; }); }

die() {
  echo "$*" >&2
  exit 1
}

# Refusals come before the cleanup trap: nothing to clean up yet
dirty="$(git status --porcelain)"
if [ -n "$dirty" ]; then
  echo "ไม่ทำแพ็กเกจ: มีไฟล์ที่แก้หรือเพิ่มแต่ยังไม่ commit แพ็กเกจต้องมีเฉพาะโค้ดที่ commit แล้ว" >&2
  echo "$dirty" >&2
  echo "commit ไฟล์เหล่านี้ หรือเก็บไว้ก่อนด้วย git stash -u (คืนด้วย git stash pop หลังทำแพ็กเกจ) แล้วรันใหม่" >&2
  exit 1
fi
[ -f deploy/local/site.env ] ||
  die "ไม่พบ deploy/local/site.env ให้คัดลอก deploy/local/site.env.example เป็นชื่อนี้ แล้วใส่โดเมนจริงที่ SITE_DOMAIN"
domain="$(sed -n 's/^SITE_DOMAIN=//p' deploy/local/site.env | tr -d '\r' | tail -n 1)"
if [ -z "$domain" ] || [ "$domain" = example.com ]; then
  die "SITE_DOMAIN ใน deploy/local/site.env ยังไม่ใช่โดเมนจริง แก้แล้วรันใหม่"
fi
docker info > /dev/null 2>&1 || die "เรียก Docker ไม่ได้ เปิด Docker Desktop ให้ทำงานก่อน แล้วรันใหม่"

# name, work, out and part are set only once this run owns what they name: cleanup removes exactly those
name='' work='' out='' part='' docker_pid='' done=0 start=$SECONDS
cache="$repo/.tmp/build-cache"

# shellcheck disable=SC2329 # invoked by the EXIT trap
cleanup() {
  local rc=$?
  trap '' HUP INT TERM PIPE
  trap - EXIT
  set +e
  if [ -n "$name" ]; then
    docker rm -f "$name" > /dev/null 2>&1
  fi
  if [ -n "$docker_pid" ]; then
    wait "$docker_pid" 2> /dev/null
  fi
  if [ -n "$work" ]; then
    rm -rf "$work"
  fi
  if [ -n "$part" ]; then
    rm -f "$cache/$node_tar$part" "$cache/SHASUMS256.txt$part"
  fi
  if [ "$done" -ne 1 ] && [ -n "$out" ]; then
    rm -f "$out" "$out.sha256"
  fi
  if [ "$rc" -ne 0 ]; then
    echo >&2
    case "$rc" in
      129 | 130 | 141 | 143) echo "build-release.sh ถูกสั่งหยุดกลางคัน (รหัส $rc)" >&2 ;;
    esac
    echo "ทำแพ็กเกจไม่สำเร็จ ลบ container และไฟล์ที่ทำค้างแล้ว ไม่มีแพ็กเกจใหม่ใน .tmp/" >&2
    exit 1
  fi
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 141' PIPE
trap 'exit 143' TERM

sha="$(git rev-parse HEAD)"
now="$(date +%s)"
id="$(date -d "@$now" +%Y%m%d-%H%M%S)-${sha:0:7}"
built="$(date -d "@$now" -Iseconds)"
mkdir -p "$repo/.tmp" "$cache/npm"
# This run owns everything named after $id once mkdir has made its work folder (mkdir is atomic). Another run in the
# same second at the same commit stops here, before cleanup has anything of that run to remove. A run that already
# finished has removed its work folder but left its package, so the package is checked after the mkdir.
mkdir "$repo/.tmp/build-$id" 2> /dev/null ||
  die "มีการทำแพ็กเกจ release $id อยู่แล้ว (โฟลเดอร์ .tmp/build-$id) รอให้เสร็จ หรือรอหนึ่งวินาทีแล้วรันใหม่"
work="$repo/.tmp/build-$id"
part=".part-$id"
[ ! -e "$repo/.tmp/menubook-$id-built.tar.gz" ] || die "มี .tmp/menubook-$id-built.tar.gz อยู่แล้ว รอหนึ่งวินาทีแล้วรันใหม่"
out="$repo/.tmp/menubook-$id-built.tar.gz"
echo "ทำแพ็กเกจ release $id จาก commit $(git log --oneline -1)"

if [ ! -f "$cache/$node_tar" ]; then
  echo "ดาวน์โหลด Node $node_version"
  curl -fsSL -o "$cache/$node_tar$part" "$node_url/$node_tar" || die "ดาวน์โหลด Node ไม่ได้ ตรวจเน็ตแล้วรันใหม่"
  mv "$cache/$node_tar$part" "$cache/$node_tar"
fi
if [ ! -f "$cache/SHASUMS256.txt" ]; then
  curl -fsSL -o "$cache/SHASUMS256.txt$part" "$node_url/SHASUMS256.txt" || die "ดาวน์โหลด SHASUMS256.txt ไม่ได้ ตรวจเน็ตแล้วรันใหม่"
  mv "$cache/SHASUMS256.txt$part" "$cache/SHASUMS256.txt"
fi
if ! (cd "$cache" && sha256sum -c --ignore-missing SHASUMS256.txt); then
  rm -f "$cache/$node_tar" "$cache/SHASUMS256.txt"
  die "ไฟล์ Node ไม่ตรงกับ SHASUMS256.txt ลบไฟล์ที่ดาวน์โหลดแล้ว รันใหม่เพื่อดาวน์โหลดใหม่"
fi

# The repository's own bytes (LF): with core.autocrlf (Git for Windows' default) git archive would write CRLF
git -c core.autocrlf=false archive --format=tar -o "$work/source.tar" HEAD

cat > "$work/build.sh" << 'IN_CONTAINER'
set -euo pipefail
# Node needs libatomic1, which the base image lacks (the VM gets it in docs/deploy-vm.md 3.3). If bullseye has
# left deb.debian.org, this build container (never the VM) takes it from archive.debian.org.
if ! ldconfig -p | grep -q 'libatomic\.so\.1'; then
  echo "--- apt-get install libatomic1"
  export DEBIAN_FRONTEND=noninteractive
  if ! { apt-get update -qq && apt-get install -y -qq --no-install-recommends libatomic1; } > /tmp/apt.log 2>&1; then
    echo "deb http://archive.debian.org/debian bullseye main" > /etc/apt/sources.list
    apt-get update -qq && apt-get install -y -qq --no-install-recommends libatomic1 > /dev/null
  fi
fi
node_dir="/opt/node/$NODE_VERSION"
rel="/srv/menubook/releases/$ID"
mkdir -p "$node_dir" "$rel"
tar -xzf "/cache/node-$NODE_VERSION-linux-x64.tar.gz" -C "$node_dir" --strip-components=1 --no-same-owner
export PATH="$node_dir/bin:$PATH" NEXT_TELEMETRY_DISABLED=1
# Built on the container's own filesystem, not on the Windows bind mount
tar -xf /work/source.tar -C "$rel" --no-same-owner
cd "$rel"
echo "--- set-domain"
bash deploy/local/set-domain.sh deploy "$SITE_DOMAIN"
echo "--- npm ci"
npm ci --no-audit --no-fund --cache /cache/npm
echo "--- next build"
NODE_OPTIONS="--no-deprecation --max-old-space-size=4096" node_modules/.bin/next build
rm -rf .next/cache
printf 'id=%s\nsha=%s\nnode=%s\nbuilt=%s\n' "$ID" "$SHA" "$(node -v)" "$BUILT" > .release-info
echo "--- tar"
# Members at the archive root, without ./ (so tar -xzf <file> deploy extracts deploy/ only)
find . -mindepth 1 -maxdepth 1 -printf '%P\n' | LC_ALL=C sort |
  tar -czf "/work/menubook-$ID-built.tar.gz" --owner=0 --group=0 --numeric-owner -T -
cd /work
sha256sum "menubook-$ID-built.tar.gz" > "menubook-$ID-built.tar.gz.sha256"
du -sm "$rel" | cut -f1 > /work/unpacked-mb
IN_CONTAINER

# The container's name comes from $id, which this run owns (the work folder above)
name="menubook-build-$id"
echo "build ใน container $name ($image) ที่ /srv/menubook/releases/$id"
# In the background, so that a signal reaches the traps while docker runs
docker run --rm --name "$name" \
  -e ID="$id" -e SHA="$sha" -e BUILT="$built" -e NODE_VERSION="$node_version" \
  -e SITE_DOMAIN="$domain" \
  -v "$(hostpath "$cache"):/cache" -v "$(hostpath "$work"):/work" \
  "$image" bash /work/build.sh < /dev/null &
docker_pid=$!
rc=0
wait "$docker_pid" || rc=$?
docker_pid=''
[ "$rc" -eq 0 ] || die "build ใน container ล้ม (รหัส $rc) ส่งข้อความด้านบนให้ผู้พัฒนา"
name=''

mv "$work/menubook-$id-built.tar.gz" "$out"
mv "$work/menubook-$id-built.tar.gz.sha256" "$out.sha256"
unpacked="$(cat "$work/unpacked-mb")"
done=1
size="$(($(stat -c %s "$out") / 1048576))"
elapsed=$((SECONDS - start))

echo
echo "เสร็จแล้ว: release $id"
echo "แพ็กเกจ: .tmp/menubook-$id-built.tar.gz ($size MB) และ .tmp/menubook-$id-built.tar.gz.sha256"
echo "ขนาดเมื่อแตกบน VM: $unpacked MB"
echo "ใช้เวลา: $((elapsed / 60)) นาที $((elapsed % 60)) วินาที"
echo "ขั้นต่อไป: คัดลอกทั้งสองไฟล์ขึ้น VM แล้วตรวจด้วย sha256sum -c ตาม docs/deploy-vm.md ข้อ 2"
