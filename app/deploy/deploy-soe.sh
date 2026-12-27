#!/bin/bash
# ==============================================================================
# deploy-soe.sh
# 部署并初始化 Python 语音评测推理服务 (story-soe) 到阿里云服务器，并交由 systemd 隔离运行
# 可单独执行，也可由 deploy.sh 在首次部署或传入 --with-soe 时自动调用
# ==============================================================================

set -o pipefail

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
RESET='\033[0m'

LOCAL_DEPLOY_CONF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_ENV_FILE="${LOCAL_DEPLOY_CONF}/.env"

if [ ! -f "${DEPLOY_ENV_FILE}" ]; then
  echo -e "${RED}错误：未找到 ${DEPLOY_ENV_FILE}，请先配置 deploy/.env。${RESET}"
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "${DEPLOY_ENV_FILE}"
set +a

if [ -z "${LOCAL_PROJECT_PATH}" ] || [ ! -d "${LOCAL_PROJECT_PATH}" ]; then
  LOCAL_PROJECT_PATH="$(cd "${LOCAL_DEPLOY_CONF}/.." && pwd)"
fi

if [ -z "${LOCAL_SOE_PATH}" ] || [ ! -d "${LOCAL_SOE_PATH}" ]; then
  if [ -d "${LOCAL_PROJECT_PATH}/Aiscore" ]; then
    LOCAL_SOE_PATH="$(cd "${LOCAL_PROJECT_PATH}/Aiscore" && pwd)"
  elif [ -d "${LOCAL_PROJECT_PATH}/../story-soe" ]; then
    LOCAL_SOE_PATH="$(cd "${LOCAL_PROJECT_PATH}/../story-soe" && pwd)"
  else
    echo -e "${RED}错误：未找到本地 Aiscore 目录，请在 deploy/.env 中配置 LOCAL_SOE_PATH。${RESET}"
    exit 1
  fi
fi

SERVER_PORT=${SERVER_PORT:-"22"}
SERVER_USER=${SERVER_USER:-"root"}
SERVER_PATH=${SERVER_PATH:-"/var/www/ymstory"}
SOE_PORT=${SOE_PORT:-"8765"}

if [[ ! ${SERVER_PATH} =~ ^/[a-zA-Z0-9_./-]+$ || ! ${SOE_PORT} =~ ^[1-9][0-9]{0,4}$ || ${SOE_PORT} -gt 65535 ]]; then
  echo "请检查服务器目录和 SOE_PORT"
  exit 1
fi
if [[ -z ${STORY_MODELS:-} && -f ${LOCAL_DEPLOY_CONF}/backend.env ]]; then
  STORY_MODELS=$(sed -n 's/^STORY_MODELS=//p' "${LOCAL_DEPLOY_CONF}/backend.env" | tr -d "\"'" | tail -n 1)
fi
STORY_MODELS=${STORY_MODELS:-/root/.cache/modelscope/hub/models/iic}
[[ ${STORY_MODELS} =~ ^/[a-zA-Z0-9_./-]+$ ]] || { echo "STORY_MODELS 需要绝对路径"; exit 1; }

export SSHPASS="${SERVER_PASS}"
SSH_OPTIONS=(
  -o StrictHostKeyChecking=accept-new
  -o PreferredAuthentications=password
  -o PubkeyAuthentication=no
  -o NumberOfPasswordPrompts=1
  -o ConnectTimeout=15
)

SOE_ZIP="/tmp/story-soe-deploy-$$.zip"
cleanup_soe() {
  unset SSHPASS
  unset SERVER_PASS
  rm -f "${SOE_ZIP}"
}
trap cleanup_soe EXIT

run_ssh() {
  sshpass -e ssh "${SSH_OPTIONS[@]}" -p "${SERVER_PORT}" "${SERVER_USER}@${SERVER_IP}" "$1"
  local rc=$?
  if [ ${rc} -ne 0 ]; then
    echo -e "${RED}错误：SSH 执行失败（退出码 ${rc}）。${RESET}"
    exit ${rc}
  fi
}

run_scp() {
  sshpass -e scp "${SSH_OPTIONS[@]}" -P "${SERVER_PORT}" "$1" "${SERVER_USER}@${SERVER_IP}:$2"
  local rc=$?
  if [ ${rc} -ne 0 ]; then
    echo -e "${RED}错误：SCP 上传失败（退出码 ${rc}）。${RESET}"
    exit ${rc}
  fi
}

echo -e "${CYAN}==================================================${RESET}"
echo -e "${CYAN} 部署 Python AI 语音评测服务 (Aiscore :${SOE_PORT})${RESET}"
echo -e "${CYAN}==================================================${RESET}"
echo -e "${YELLOW}本地 Aiscore：${LOCAL_SOE_PATH}${RESET}"

# 1. 检查远程 Python (>=3.10) 与 ffmpeg/ffprobe
echo -e "${CYAN}[SOE 1/4] 检查远程 Python 与 FFmpeg 环境...${RESET}"
run_ssh "
set -e
grep -qw memory /sys/fs/cgroup/cgroup.controllers
grep -qw cpu /sys/fs/cgroup/cgroup.controllers
test -e /sys/fs/cgroup/system.slice/memory.swap.max
command -v systemctl
test \$(id -u) -eq 0
command -v ffmpeg >/dev/null 2>&1 || { echo 'MISSING_FFMPEG: 服务器未安装 ffmpeg，请先执行 apt/yum install -y ffmpeg'; exit 1; }
command -v ffprobe >/dev/null 2>&1 || { echo 'MISSING_FFPROBE: 服务器未安装 ffprobe'; exit 1; }
PY_BIN=''
for cand in python3.11 python3.12 python3.10 python3; do
  if command -v \"\${cand}\" >/dev/null 2>&1; then
    if \"\${cand}\" -c 'import sys; assert sys.version_info >= (3, 10)' 2>/dev/null; then
      PY_BIN=\"\${cand}\"
      break
    fi
  fi
done
if [ -z \"\${PY_BIN}\" ]; then
  echo 'MISSING_PYTHON: 服务器需要 Python >= 3.10（推荐 python3.11 + python3.11-venv）'
  exit 1
fi
echo \"SOE_ENV_OK (\${PY_BIN}, \$(ffmpeg -version | head -n 1))\"
"
echo -e "${GREEN}✔ 远程 Python 与 FFmpeg 环境就绪。${RESET}"

# 2. 打包本地 story-soe（排除 .venv / __pycache__ / reports）
echo -e "${CYAN}[SOE 2/4] 打包 story-soe 代码...${RESET}"
PARENT_DIR="$(dirname "${LOCAL_SOE_PATH}")"
SOE_DIR_NAME="$(basename "${LOCAL_SOE_PATH}")"
cd "${PARENT_DIR}" || exit 1
zip -q -r "${SOE_ZIP}" "${SOE_DIR_NAME}" \
  -x "${SOE_DIR_NAME}/.venv/*" \
     "${SOE_DIR_NAME}/**/__pycache__/*" \
     "${SOE_DIR_NAME}/reports/*" \
     "${SOE_DIR_NAME}/*.command" \
     "*.DS_Store" || exit 1

run_ssh "mkdir -p '${SERVER_PATH}/.staging' '${SERVER_PATH}/Aiscore' '${SERVER_PATH}/logs'"
run_scp "${SOE_ZIP}" "${SERVER_PATH}/.staging/story-soe.zip"
run_scp "${LOCAL_DEPLOY_CONF}/soe-service.sh" "${SERVER_PATH}/soe-service.sh"
run_scp "${LOCAL_DEPLOY_CONF}/ecosystem.config.js" "${SERVER_PATH}/ecosystem.config.js"
echo -e "${GREEN}✔ Aiscore 代码上传完成。${RESET}"

# 3. 远程解压、建 .venv、安装 Python 依赖并下载/校验 FunASR 模型
echo -e "${CYAN}[SOE 3/4] 安装 Python 依赖并检查 FunASR 模型（首次可能需要几分钟）...${RESET}"
run_ssh "
set -e
STAGE='${SERVER_PATH}/.staging/soe_release'
rm -rf \"\${STAGE}\"
mkdir -p \"\${STAGE}\"
unzip -q -o '${SERVER_PATH}/.staging/story-soe.zip' -d \"\${STAGE}\"
rm -f '${SERVER_PATH}/.staging/story-soe.zip'

SRC_DIR=\"\${STAGE}/${SOE_DIR_NAME}\"
if command -v rsync >/dev/null 2>&1; then
  rsync -a --delete --exclude='.venv/' \"\${SRC_DIR}/\" '${SERVER_PATH}/Aiscore/'
else
  cp -R \"\${SRC_DIR}/.\" '${SERVER_PATH}/Aiscore/'
fi
rm -rf \"\${STAGE}\"

cd '${SERVER_PATH}/Aiscore'
PY_BIN=''
for cand in python3.11 python3.12 python3.10 python3; do
  if command -v \"\${cand}\" >/dev/null 2>&1; then
    if \"\${cand}\" -c 'import sys; assert sys.version_info >= (3, 10)' 2>/dev/null; then
      PY_BIN=\"\${cand}\"
      break
    fi
  fi
done

if [ ! -x .venv/bin/python ]; then
  \"\${PY_BIN}\" -m venv .venv
fi

.venv/bin/python -m pip install --upgrade pip -i https://pypi.tuna.tsinghua.edu.cn/simple -q
# 优先安装 CPU 版 PyTorch/torchaudio（无 GPU 服务器省 ~5GB 磁盘且更快）
if ! .venv/bin/python -c 'import importlib.metadata as m; assert all(m.version(p)==\"2.7.0+cpu\" for p in (\"torch\",\"torchaudio\"))' 2>/dev/null; then
  .venv/bin/python -m pip install --no-cache-dir torch==2.7.0 torchaudio==2.7.0 --index-url https://download.pytorch.org/whl/cpu
fi
.venv/bin/python -m pip install --no-cache-dir -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple

# 下载/校验本地 FunASR (SeACo-Paraformer + FSMN-VAD) 模型，已存在时自动跳过
STORY_MODELS='${STORY_MODELS}' .venv/bin/python -m src.models
"
echo -e "${GREEN}✔ Python 依赖与 FunASR 模型已就绪。${RESET}"

# Migrate only the legacy SOE process. Keep the worker paused until inference passes.
run_ssh "
set -e
cd '${SERVER_PATH}'
# Only the old PM2-based worker lacks the /readyz gate. Preserve its
# previous online state across failed upgrades and subsequent retries.
if command -v pm2 >/dev/null && pm2 describe ymstory-soe >/dev/null 2>&1; then
  if pm2 pid ymstory-worker | grep -Eq '^[1-9][0-9]*$'; then
    touch .resume-ymstory-worker
    pm2 stop ymstory-worker
  fi
  pm2 delete ymstory-soe
  pm2 save
fi
bash soe-service.sh install '${SOE_PORT}' '${STORY_MODELS}'
if [ -f .resume-ymstory-worker ]; then
  pm2 restart ymstory-worker
  pm2 save
  rm -f .resume-ymstory-worker
fi
"
echo "ymstory-soe 模型推理与资源隔离检查通过"
