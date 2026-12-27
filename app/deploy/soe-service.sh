#!/usr/bin/env bash
# Run from the deployment root. Only the inference service and its children
# belong to this unit. The shared PM2 daemon must stay outside the limits.
set -euo pipefail
base=$PWD
port=${2:-8765}
unit=ymstory-soe.service
[[ $base =~ ^/[a-zA-Z0-9_./-]+$ && $port =~ ^[1-9][0-9]{0,4}$ && $port -le 65535 ]]
limits() {
  local group=$1 quota period
  [[ $(cat "$group/memory.max") == 2550136832 ]] || return 1
  [[ $(cat "$group/memory.high") == 2483027968 ]] || return 1
  [[ $(cat "$group/memory.swap.max") == 268435456 ]] || return 1
  read -r quota period < "$group/cpu.max"
  [[ $quota != max && $quota == "$period" ]]
}
check() {
  local pid group
  pid=$(systemctl show -p MainPID --value "$unit")
  [[ $pid -gt 0 ]] || return 1
  group=$(systemctl show -p ControlGroup --value "$unit")
  [[ $group == /system.slice/ymstory-soe.service ]] || return 1
  limits "/sys/fs/cgroup$group" || return 1
  curl --max-time 3 -fsS "http://127.0.0.1:$port/readyz" |
    python3 -c 'import json,sys
d=json.load(sys.stdin)
sys.exit(0 if d.get("ready") is True and d.get("pid")==int(sys.argv[1]) else 1)' "$pid"
}
case "$1" in
  guard)
    limits "/sys/fs/cgroup/system.slice/$unit"
    ;;
  check)
    systemctl is-active --quiet "$unit"
    check
    ;;
  install)
    [[ $EUID == 0 && -x Aiscore/.venv/bin/python && -s Aiscore/examples/story.mp3 ]]
    [[ -f /sys/fs/cgroup/cgroup.controllers ]]
    model_root=${3:-/root/.cache/modelscope/hub/models/iic}
    [[ $model_root =~ ^/[a-zA-Z0-9_./-]+$ ]]
    cat > "/etc/systemd/system/$unit" <<UNIT
[Unit]
Description=YMStory local speech scoring
After=local-fs.target
StartLimitIntervalSec=600
StartLimitBurst=3

[Service]
Type=exec
WorkingDirectory=$base
ExecStartPre=/bin/bash $base/soe-service.sh guard $port
ExecStart=$base/Aiscore/.venv/bin/python -m uvicorn src.api:app --app-dir $base/Aiscore --host 127.0.0.1 --port $port --workers 1 --limit-concurrency 6
Environment=STORY_WARMUP=1 STORY_MODELS=$model_root PYTHONUNBUFFERED=1
Environment=OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 NUMEXPR_NUM_THREADS=1 MALLOC_ARENA_MAX=2
# Keep freed initialization tensors out of the long-lived glibc heap.
Environment=MALLOC_MMAP_THRESHOLD_=131072 MALLOC_TRIM_THRESHOLD_=131072
MemoryHigh=2368M
MemoryMax=2432M
MemorySwapMax=256M
CPUQuota=100%
Nice=10
TasksMax=64
OOMPolicy=kill
Restart=on-failure
RestartSec=20
TimeoutStopSec=190
PrivateTmp=yes
NoNewPrivileges=yes

[Install]
WantedBy=multi-user.target
UNIT
    systemctl daemon-reload
    systemctl enable "$unit"
    systemctl reset-failed "$unit" || true
    systemctl restart "$unit"
    for attempt in {1..90}; do
      if check 2>/dev/null; then
        echo "SOE_READY (sample inference and cgroup limits verified)"
        exit 0
      fi
      systemctl is-active --quiet "$unit" || break
      sleep 2
    done
    journalctl -u "$unit" -n 20 --no-pager
    exit 1
    ;;
  *) exit 2 ;;
esac
