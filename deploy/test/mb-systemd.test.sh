#!/usr/bin/env bash
# Runs mb under a real systemd 247 (Debian 11) in a privileged debian:bullseye container (systemd as PID 1,
# cgroup v2) and checks what the stubs in release.test.sh cannot: the memory limit kills, the password is
# nowhere on a command line or in the journal, the scope's memory.stat has "anon" (what release.sh samples),
# the command runs with oom_score_adj 1000, runuser has no pam_systemd.
# Needs Docker Desktop (privileged containers). Run: bash deploy/test/mb-systemd.test.sh
set -euo pipefail

if [ -z "${MB_IN_CONTAINER:-}" ]; then
  here="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && { pwd -W 2> /dev/null || pwd; })"
  export MSYS_NO_PATHCONV=1
  name="mbsystemd-$$"
  # shellcheck disable=SC2329 # invoked by the EXIT trap
  cleanup() { docker rm -f "$name" > /dev/null 2>&1 || true; }
  trap cleanup EXIT
  # bullseye's security archive is gone from deb.debian.org, so use archive.debian.org
  docker build -q -t menubook-systemd-test - > /dev/null <<'DOCKERFILE'
FROM debian:bullseye
RUN echo "deb http://archive.debian.org/debian bullseye main" > /etc/apt/sources.list \
 && echo "deb http://archive.debian.org/debian-security bullseye-security main" >> /etc/apt/sources.list \
 && apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends \
    systemd systemd-sysv dbus procps util-linux nodejs > /dev/null \
 && useradd --system --home-dir /srv/menubook --shell /usr/sbin/nologin menubook \
 && mkdir -p /srv/menubook/home /srv/menubook/current && chown menubook /srv/menubook/home /srv/menubook/current
CMD ["/lib/systemd/systemd"]
DOCKERFILE
  docker run -d --name "$name" --privileged --cgroupns=private --tmpfs /run --tmpfs /run/lock \
    -v "$here:/deploy:ro" menubook-systemd-test > /dev/null
  state=''
  for _ in $(seq 1 60); do
    state="$(docker exec "$name" systemctl is-system-running 2> /dev/null || true)"
    case "$state" in running | degraded) break ;; esac
    sleep 1
  done
  case "$state" in running | degraded) ;; *) echo "ไม่ผ่าน: systemd ใน container ไม่พร้อม (สถานะ: $state)"; exit 1 ;; esac
  docker exec -e MB_IN_CONTAINER=1 -e ADMIN_PASSWORD=probe-pass-8472 "$name" bash /deploy/test/mb-systemd.test.sh
  exit $?
fi

# ---- inside the container, as root, systemd is PID 1 ----
fails=0
ok() { echo "ผ่าน: $1"; }
bad() { echo "ไม่ผ่าน: $1"; fails=$((fails + 1)); }
export MB_RELEASE_DIR=/srv/menubook/current
mb=(bash /deploy/bin/mb)

echo "--- memory limit kills inside mb's scope"
rc=0
MB_UNIT=mb-oom-test "${mb[@]}" --memory 200M exec node -e 'const a=[];for(;;){a.push(Buffer.alloc(10*1024*1024,1))}' > /dev/null 2>&1 || rc=$?
if [ "$rc" -eq 137 ]; then ok "ออกด้วย 137 เมื่อเกิน MemoryMax"; else bad "ออกด้วย $rc (ควรเป็น 137)"; fi
sleep 1
journalctl -b --no-pager > /tmp/journal # to a file first: grep -q in a pipe would SIGPIPE journalctl under pipefail
if grep -q 'mb-oom-test.scope: A process of this unit has been killed by the OOM killer' /tmp/journal; then
  ok "OOM kill เกิดใน scope ของ mb"
else
  bad "ไม่พบ OOM kill ใน scope mb-oom-test"
fi

echo "--- running scope: cgroup, memory.stat, oom_score_adj, password"
# ADMIN_PASSWORD is in this script's environment (docker exec -e), never on a command line
MB_UNIT=mb-run-test "${mb[@]}" exec sleep 6 &
sleep 3
pid="$(pgrep -x sleep | head -n 1)"
if grep -q 'mb-run-test.scope' "/proc/$pid/cgroup"; then ok "/proc/<pid>/cgroup ชี้ scope ของ mb"; else bad "cgroup ของ child ไม่ใช่ scope ของ mb: $(cat "/proc/$pid/cgroup")"; fi
cg="$(systemctl show -p ControlGroup --value mb-run-test.scope)"
anon="$(awk '$1 == "anon" {print $2}' "/sys/fs/cgroup$cg/memory.stat" 2> /dev/null || true)"
if [[ "$anon" =~ ^[0-9]+$ ]]; then ok "anon ใน memory.stat อ่านได้ ($anon bytes) ตาม path ที่ release.sh ใช้"; else bad "anon ใน memory.stat อ่านไม่ได้ (cg=$cg)"; fi
adj="$(cat "/proc/$pid/oom_score_adj")"
if [ "$adj" = 1000 ]; then ok "child รันด้วย oom_score_adj 1000 (ถูกเลือกฆ่าก่อนเมื่อทั้งเครื่องหน่วยความจำหมด)"; else bad "oom_score_adj ของ child เป็น $adj (ควรเป็น 1000)"; fi
ps -eo args > /tmp/ps.out
if grep -F 'probe-pass' /tmp/ps.out | grep -vF 'grep -F'; then
  bad "พบรหัสผ่านใน ps"
else
  ok "ไม่พบรหัสผ่านใน ps ระหว่างรัน"
fi
tr '\0' '\n' < "/proc/$pid/environ" > /tmp/child.env
if grep -q '^ADMIN_PASSWORD=probe-pass-8472$' /tmp/child.env; then ok "child เห็น ADMIN_PASSWORD ใน environment"; else bad "child ไม่เห็น ADMIN_PASSWORD"; fi
wait
sleep 1
journalctl -b --no-pager > /tmp/journal
if grep -q 'probe-pass' /tmp/journal; then bad "พบรหัสผ่านใน journal"; else ok "ไม่พบรหัสผ่านใน journal"; fi
if grep -q 'Started menubook mb' /tmp/journal; then ok "journal ใช้คำอธิบายคงที่ 'menubook mb'"; else bad "ไม่พบคำอธิบาย menubook mb ใน journal"; fi

echo "--- systemctl stop <unit>.scope ends the whole command (release.sh's cleanup after a signal)"
# Like release.sh: the lock fd is inherited by everything mb starts
(
  exec 9> /run/mb-stop-test.lock
  flock -n 9
  MB_UNIT=mb-stop-test exec "${mb[@]}" exec sh -c 'sleep 60 & sleep 60'
) > /dev/null 2>&1 &
mbpid=$!
sleep 3
running="$(pgrep -cx sleep || true)"
if [ "$running" -ge 2 ]; then ok "มีโปรเซสใน scope ก่อน stop (การทดสอบมีผล)"; else bad "ไม่มีโปรเซสใน scope ก่อน stop ($running)"; fi
systemctl stop mb-stop-test.scope
wait "$mbpid" || true
if pgrep -x sleep > /dev/null; then bad "ยังมีโปรเซสของ scope ค้างหลัง systemctl stop"; else ok "systemctl stop หยุดทุกโปรเซสใน scope"; fi
if flock -n /run/mb-stop-test.lock true; then ok "lock ว่างหลังหยุด scope"; else bad "lock ยังถูกถือหลังหยุด scope"; fi

echo "--- runuser has no pam_systemd"
# mb uses runuser without -l, which reads /etc/pam.d/runuser (runuser-l, for -l, does have pam_systemd)
if grep -qs pam_systemd /etc/pam.d/runuser; then bad "runuser ใช้ pam_systemd"; else ok "runuser ไม่ใช้ pam_systemd"; fi

[ "$fails" -eq 0 ] || { echo "ล้ม $fails รายการ"; exit 1; }
echo "ผ่านทั้งหมด"
