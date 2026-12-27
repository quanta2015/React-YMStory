#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ ! -x .venv/bin/python ]] || ! command -v ffprobe >/dev/null || ! command -v ffmpeg >/dev/null; then
  echo "请先按 README.md 安装 Python 环境和 FFmpeg。"
  exit 1
fi
echo "请在浏览器打开 http://127.0.0.1:8765 ，按 Control+C 停止服务。"
exec .venv/bin/python -m uvicorn src.api:app --host 127.0.0.1 --port 8765
