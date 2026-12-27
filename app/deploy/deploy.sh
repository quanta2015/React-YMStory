#!/bin/bash
# ==============================================================================
# deploy.sh
# 杭州市余杭区云会小学 · 云美故事音频评分系统
# 自动化编译与发布到阿里云服务器（默认 8088 端口，参考 heart 项目部署规范）
#
# 用法：
#   ./deploy.sh            # 部署前后端 + Worker；若服务器尚未部署 story-soe，会自动一并部署并启动
#   ./deploy.sh --with-soe # 强制同时更新并重启 Python story-soe 推理服务
#
# 配置文件隔离：
#   deploy/.env         — 仅保存在本地（SSH IP/端口/密码/目标目录），永不上传
#   deploy/backend.env  — 仅保存生产后端运行环境变量，上传至 ${SERVER_PATH}/backend/.env (600)
# ==============================================================================

set -o pipefail

FORCE_WITH_SOE=0
for arg in "$@"; do
  if [ "${arg}" = "--with-soe" ]; then
    FORCE_WITH_SOE=1
  fi
done

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
RESET='\033[0m'

LOCAL_DEPLOY_CONF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_ENV_FILE="${LOCAL_DEPLOY_CONF}/.env"
BACKEND_ENV_FILE="${LOCAL_DEPLOY_CONF}/backend.env"

echo -e "${CYAN}==================================================${RESET}"
echo -e "${CYAN} 云美故事音频评分系统 — 阿里云 8088 端口自动部署${RESET}"
echo -e "${CYAN}==================================================${RESET}"
echo -e "${YELLOW}部署配置目录：${LOCAL_DEPLOY_CONF}${RESET}"

# 1. 检查本地部署配置 deploy/.env
if [ ! -f "${DEPLOY_ENV_FILE}" ]; then
  echo -e "${RED}未找到本地部署配置：${DEPLOY_ENV_FILE}${RESET}"
  if [ -f "${LOCAL_DEPLOY_CONF}/.env.example" ]; then
    cp "${LOCAL_DEPLOY_CONF}/.env.example" "${DEPLOY_ENV_FILE}"
    chmod 600 "${DEPLOY_ENV_FILE}"
    echo -e "${YELLOW}已自动创建模板：${DEPLOY_ENV_FILE}${RESET}"
    echo -e "${YELLOW}请填写阿里云 SERVER_IP、SERVER_PASS 等配置后重新执行。${RESET}"
  fi
  exit 1
fi

# 2. 检查后端生产配置 deploy/backend.env
if [ ! -f "${BACKEND_ENV_FILE}" ]; then
  echo -e "${RED}未找到后端生产配置：${BACKEND_ENV_FILE}${RESET}"
  if [ -f "${LOCAL_DEPLOY_CONF}/backend.env.example" ]; then
    cp "${LOCAL_DEPLOY_CONF}/backend.env.example" "${BACKEND_ENV_FILE}"
    chmod 600 "${BACKEND_ENV_FILE}"
    echo -e "${YELLOW}已自动创建模板：${BACKEND_ENV_FILE}${RESET}"
    echo -e "${YELLOW}请填写 MySQL 密码、JWT_SECRET 等生产变量后重新执行。${RESET}"
  fi
  exit 1
fi

chmod 600 "${DEPLOY_ENV_FILE}" "${BACKEND_ENV_FILE}"

set -a
# shellcheck disable=SC1090
source "${DEPLOY_ENV_FILE}"
set +a
echo -e "${GREEN}✔ 已加载本地部署配置 deploy/.env${RESET}"

# 3. 自动定位本地项目根目录（包含 frontend 与 backend）
if [ -z "${LOCAL_PROJECT_PATH}" ] || [ ! -d "${LOCAL_PROJECT_PATH}" ]; then
  if [ -d "${LOCAL_DEPLOY_CONF}/../frontend" ] && [ -d "${LOCAL_DEPLOY_CONF}/../backend" ]; then
    LOCAL_PROJECT_PATH="$(cd "${LOCAL_DEPLOY_CONF}/.." && pwd)"
    echo -e "${YELLOW}自动检测项目目录：${LOCAL_PROJECT_PATH}${RESET}"
  else
    echo -e "${RED}错误：无法定位包含 frontend 和 backend 的项目根目录。${RESET}"
    exit 1
  fi
fi

# 4. 校验服务器配置
if [ -z "${SERVER_IP}" ] || [ "${SERVER_IP}" = "12.34.56.78" ]; then
  echo -e "${RED}错误：请在 deploy/.env 中填写正确的阿里云 SERVER_IP。${RESET}"
  exit 1
fi
if [ -z "${SERVER_PASS}" ] || [ "${SERVER_PASS}" = "YourServerPasswordHere" ]; then
  echo -e "${RED}错误：请在 deploy/.env 中填写正确的 SERVER_PASS。${RESET}"
  exit 1
fi

SERVER_PORT=${SERVER_PORT:-"22"}
SERVER_USER=${SERVER_USER:-"root"}
SERVER_PATH=${SERVER_PATH:-"/var/www/ymstory"}
DEPLOY_PORT=${DEPLOY_PORT:-"8088"}
SOE_PORT=${SOE_PORT:-"8765"}

# 5. 安全校验 backend.env（子 shell 解析，剥离引号后严格校验）
FORBIDDEN_KEYS=("SERVER_PASS" "LOCAL_PROJECT_PATH" "SSHPASS")
for key in "${FORBIDDEN_KEYS[@]}"; do
  if grep -Eq "^[[:space:]]*${key}[[:space:]]*=" "${BACKEND_ENV_FILE}"; then
    echo -e "${RED}安全错误：backend.env 中禁止出现 ${key}（该变量只能放在 deploy/.env）。${RESET}"
    exit 1
  fi
done

BACKEND_CHECK_OUT=$(
  set -a
  # shellcheck disable=SC1090
  source "${BACKEND_ENV_FILE}"
  set +a
  if [ -z "${JWT_SECRET}" ] || [ "${JWT_SECRET}" = "PleaseReplaceWithRandom32CharSecretKey" ] || [ "${JWT_SECRET}" = "change-me-in-production" ] || [ ${#JWT_SECRET} -lt 16 ]; then
    echo "ERR_JWT"
    exit 1
  fi
  if [ "${DB_PASSWORD}" = "YourSecureMySQLPasswordHere" ]; then
    echo "ERR_DB_PASS"
    exit 1
  fi
  if [ "${DEFAULT_ADMIN_PASS}" = "ChangeThisAdminPass2026!" ]; then
    echo "ERR_ADMIN_PASS"
    exit 1
  fi
  B_PORT="${PORT:-3001}"
  if [ "${B_PORT}" != "${DEPLOY_PORT}" ]; then
    echo "ERR_PORT:${B_PORT}"
    exit 1
  fi
  echo "OK"
)
if [ "${BACKEND_CHECK_OUT}" != "OK" ]; then
  case "${BACKEND_CHECK_OUT}" in
    ERR_JWT) echo -e "${RED}安全错误：deploy/backend.env 中的 JWT_SECRET 必须配置为 16 位以上非占位随机密钥。${RESET}" ;;
    ERR_DB_PASS) echo -e "${RED}安全错误：请替换 deploy/backend.env 中的占位 DB_PASSWORD。${RESET}" ;;
    ERR_ADMIN_PASS) echo -e "${RED}安全错误：请替换 deploy/backend.env 中的占位 DEFAULT_ADMIN_PASS。${RESET}" ;;
    ERR_PORT:*) echo -e "${RED}配置不一致：deploy/.env 的 DEPLOY_PORT=${DEPLOY_PORT} 与 backend.env 的 PORT=${BACKEND_CHECK_OUT#ERR_PORT:} 不一致。${RESET}" ;;
    *) echo -e "${RED}安全错误：无法解析 deploy/backend.env，请检查语法。${RESET}" ;;
  esac
  exit 1
fi
echo -e "${GREEN}✔ backend.env 安全与端口一致性检查通过（PORT=${DEPLOY_PORT}）。${RESET}"

echo ""
echo -e "${YELLOW}本地项目：${LOCAL_PROJECT_PATH}${RESET}"
echo -e "${YELLOW}目标服务器：${SERVER_USER}@${SERVER_IP}:${SERVER_PORT}${RESET}"
echo -e "${YELLOW}远程目录：${SERVER_PATH}${RESET}"
echo -e "${YELLOW}服务端口：${DEPLOY_PORT}${RESET}"

# 6. 检查 sshpass
if ! command -v sshpass >/dev/null 2>&1; then
  echo -e "${YELLOW}未检测到 sshpass，尝试通过 Homebrew 安装...${RESET}"
  if command -v brew >/dev/null 2>&1; then
    brew install hudochenkov/sshpass/sshpass || {
      echo -e "${RED}sshpass 安装失败，请手动执行：brew install hudochenkov/sshpass/sshpass${RESET}"
      exit 1
    }
  else
    echo -e "${RED}未安装 sshpass 且未找到 Homebrew，请先安装 sshpass。${RESET}"
    exit 1
  fi
fi

export SSHPASS="${SERVER_PASS}"
SSH_OPTIONS=(
  -o StrictHostKeyChecking=accept-new
  -o PreferredAuthentications=password
  -o PubkeyAuthentication=no
  -o NumberOfPasswordPrompts=1
  -o ConnectTimeout=15
)

cleanup_on_exit() {
  unset SSHPASS
  unset SERVER_PASS
  if [ -n "${LOCAL_PROJECT_PATH}" ]; then
    rm -rf "${LOCAL_PROJECT_PATH}/backend/public" "${LOCAL_PROJECT_PATH}/backend.zip"
  fi
}
trap cleanup_on_exit EXIT

run_ssh() {
  local cmd="$1"
  sshpass -e ssh "${SSH_OPTIONS[@]}" -p "${SERVER_PORT}" "${SERVER_USER}@${SERVER_IP}" "${cmd}"
  local rc=$?
  if [ ${rc} -ne 0 ]; then
    echo -e "${RED}错误：SSH 远程命令执行失败（退出码 ${rc}）。${RESET}"
    exit ${rc}
  fi
}

run_scp() {
  local src="$1"
  local dest="$2"
  sshpass -e scp "${SSH_OPTIONS[@]}" -P "${SERVER_PORT}" "${src}" "${SERVER_USER}@${SERVER_IP}:${dest}"
  local rc=$?
  if [ ${rc} -ne 0 ]; then
    echo -e "${RED}错误：SCP 上传 ${src} 失败（退出码 ${rc}）。${RESET}"
    exit ${rc}
  fi
}

echo ""
echo -e "${CYAN}测试阿里云服务器 SSH 连接及基础环境（unzip / node >= 18）...${RESET}"
run_ssh "
set -e
command -v unzip >/dev/null 2>&1 || { echo 'MISSING_UNZIP: 服务器未安装 unzip，请先执行 apt/yum install -y unzip'; exit 1; }
command -v node >/dev/null 2>&1 || { echo 'MISSING_NODE: 服务器未安装 Node.js (>=18)'; exit 1; }
NODE_MAJOR=\$(node -p 'process.versions.node.split(\".\")[0]')
if [ \"\${NODE_MAJOR}\" -lt 18 ]; then
  echo \"OLD_NODE: 服务器 Node.js 版本为 v\$(node -v)，需要 >= 18\"; exit 1;
fi
echo \"REMOTE_OK (Node \$(node -v))\"
"
echo -e "${GREEN}✔ 远程基础环境校验通过。${RESET}"

if ! grep -Eq "^SOE_API_URL=['\"]?http://127[.]0[.]0[.]1:${SOE_PORT}/?['\"]?$" "${BACKEND_ENV_FILE}"; then
  echo "backend.env 的 SOE_API_URL 必须指向本机配置的 SOE_PORT"
  exit 1
fi
# 检查远程是否已安装 Aiscore，首次部署或指定 --with-soe 时自动部署 Python 推理服务
REMOTE_SOE_READY=$(sshpass -e ssh "${SSH_OPTIONS[@]}" -p "${SERVER_PORT}" "${SERVER_USER}@${SERVER_IP}" \
  "cd '${SERVER_PATH}' && test -f soe-service.sh && systemctl is-enabled --quiet ymstory-soe.service && echo YES || echo NO")
if [ "${FORCE_WITH_SOE}" -eq 1 ] || [ "${REMOTE_SOE_READY}" != "YES" ]; then
  echo ""
  echo -e "${YELLOW}检测到需要初始化/更新 Python 语音评测服务 (Aiscore)，开始自动部署...${RESET}"
  bash "${LOCAL_DEPLOY_CONF}/deploy-soe.sh" || exit 1
else
  echo -e "${GREEN}✔ 远程 Aiscore 已存在（如需更新 Python 评测代码，请运行 ./deploy.sh --with-soe）。${RESET}"
fi

run_ssh "cd '${SERVER_PATH}' && bash soe-service.sh check '${SOE_PORT}'"

# ==============================================================================
# [1/5] 本地编译 React (Vite) 前端
# ==============================================================================
echo ""
echo -e "${CYAN}[1/5] 本地编译前端 (Vite)...${RESET}"
cd "${LOCAL_PROJECT_PATH}/frontend" || exit 1
npm install --include=dev --registry=https://registry.npmmirror.com || exit 1
npm run build || exit 1

if [ ! -f "${LOCAL_PROJECT_PATH}/frontend/dist/index.html" ]; then
  echo -e "${RED}错误：未找到前端编译产物 frontend/dist/index.html。${RESET}"
  exit 1
fi
echo -e "${GREEN}✔ 前端编译完成。${RESET}"

# ==============================================================================
# [2/5] 合并前端静态资源到 backend/public 并打包（排除 uploads 与 .env）
# ==============================================================================
echo ""
echo -e "${CYAN}[2/5] 构建部署压缩包 backend.zip...${RESET}"
cd "${LOCAL_PROJECT_PATH}" || exit 1
rm -rf backend/public backend.zip
mkdir -p backend/public
cp -R frontend/dist/. backend/public/

zip -q -r backend.zip backend \
  -x "backend/node_modules/*" \
     "backend/uploads/*" \
     "backend/temp/*" \
     "backend/tests/*" \
     "backend/.env" \
     "backend/.env.*" \
     "backend/*.log" \
     "*.DS_Store"

ZIP_RC=$?
rm -rf backend/public
if [ ${ZIP_RC} -ne 0 ]; then
  echo -e "${RED}错误：构建 backend.zip 失败。${RESET}"
  exit 1
fi
echo -e "${GREEN}✔ backend.zip 构建完成（已排除本地 uploads 与 .env）。${RESET}"

# ==============================================================================
# [3/5] 上传程序包、生产环境配置（600 权限）与 PM2 配置
# ==============================================================================
echo ""
echo -e "${CYAN}[3/5] 上传部署文件至阿里云服务器...${RESET}"
run_ssh "
umask 077
mkdir -p '${SERVER_PATH}/logs' '${SERVER_PATH}/backend/uploads' '${SERVER_PATH}/.staging'
touch '${SERVER_PATH}/.staging/.env.new'
chmod 600 '${SERVER_PATH}/.staging/.env.new'
"
run_scp "${LOCAL_PROJECT_PATH}/backend.zip" "${SERVER_PATH}/.staging/backend.zip"
run_scp "${BACKEND_ENV_FILE}" "${SERVER_PATH}/.staging/.env.new"
run_scp "${LOCAL_DEPLOY_CONF}/ecosystem.config.js" "${SERVER_PATH}/ecosystem.config.js"
rm -f "${LOCAL_PROJECT_PATH}/backend.zip"
echo -e "${GREEN}✔ 文件上传至暂存区完成，已清理本地临时压缩包。${RESET}"

# ==============================================================================
# [4/5] 暂存区解压、安装依赖、初始化数据库，成功后原子切换并重启 PM2
# ==============================================================================
echo ""
echo -e "${CYAN}[4/5] 暂存区安装依赖并平滑切换上线（端口 ${DEPLOY_PORT}）...${RESET}"
run_ssh "
set -e
STAGE='${SERVER_PATH}/.staging/release'
rm -rf \"\${STAGE}\"
mkdir -p \"\${STAGE}\"
unzip -q -o '${SERVER_PATH}/.staging/backend.zip' -d \"\${STAGE}\"
install -m 600 '${SERVER_PATH}/.staging/.env.new' \"\${STAGE}/backend/.env\"
rm -f '${SERVER_PATH}/.staging/backend.zip' '${SERVER_PATH}/.staging/.env.new'

cd \"\${STAGE}/backend\"
npm install --omit=dev --registry=https://registry.npmmirror.com

# 幂等初始化数据库表与默认管理员账号（在切换线上前验证 DB 连通性）
node scripts/init-db.js

# 保留线上已有 uploads/ 目录，安全同步新版本代码、node_modules、public 与 .env
mkdir -p '${SERVER_PATH}/backend/uploads'
if command -v rsync >/dev/null 2>&1; then
  rsync -a --delete --exclude='uploads/' \"\${STAGE}/backend/\" '${SERVER_PATH}/backend/'
else
  mv '${SERVER_PATH}/backend/uploads' '${SERVER_PATH}/.staging/uploads_keep'
  rm -rf '${SERVER_PATH}/backend'
  mv \"\${STAGE}/backend\" '${SERVER_PATH}/backend'
  mv '${SERVER_PATH}/.staging/uploads_keep' '${SERVER_PATH}/backend/uploads'
fi
chmod 600 '${SERVER_PATH}/backend/.env'
rm -rf '${SERVER_PATH}/.staging'

# 已预热的推理进程独立运行，常规发布只重载 API 与 Worker
cd '${SERVER_PATH}'
if ! command -v pm2 >/dev/null 2>&1; then
  npm install -g pm2 --registry=https://registry.npmmirror.com
fi
pm2 startOrReload ecosystem.config.js --update-env
pm2 status ymstory-backend ymstory-worker
"
echo -e "${GREEN}✔ 远程三进程服务切换并启动完成。${RESET}"

# ==============================================================================
# [5/5] 健康检查（8088 主服务 + 8765 Python 推理服务）
# ==============================================================================
echo ""
echo -e "${CYAN}[5/5] 执行健康检查（API :${DEPLOY_PORT} 与 SOE :${SOE_PORT}）...${RESET}"
run_ssh "
API_OK=0
for i in \$(seq 1 10); do
  if curl --max-time 5 -fsS 'http://127.0.0.1:${DEPLOY_PORT}/api/health'; then
    echo ''
    API_OK=1
    break
  fi
  sleep 1
done
if [ \"\${API_OK}\" -ne 1 ]; then
  echo 'API_HEALTH_CHECK_FAILED'
  exit 1
fi

cd '${SERVER_PATH}' || exit 1
bash soe-service.sh check '${SOE_PORT}' || exit 1
pm2 pid ymstory-worker | grep -Eq '^[1-9][0-9]*$' || exit 1
pm2 pid ymstory-backend | grep -Eq '^[1-9][0-9]*$' || exit 1
pm2 save || exit 1
"

echo ""
echo -e "${GREEN}==================================================${RESET}"
echo -e "${GREEN} ✔ 全栈部署成功！（API + Worker + Python story-soe）${RESET}"
echo -e "${GREEN} 访问地址：http://${SERVER_IP}:${DEPLOY_PORT}${RESET}"
echo -e "${YELLOW} 提醒：请确认阿里云安全组与服务器防火墙已放行 TCP ${DEPLOY_PORT} 端口。${RESET}"
echo -e "${YELLOW}       （8765 仅本机回环访问，无需对外开放）${RESET}"
echo -e "${GREEN}==================================================${RESET}"
