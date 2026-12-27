"""File boundary and streaming decode. Never pass a client URL to FFmpeg."""
import json
import subprocess
from pathlib import Path

import numpy as np

LIMIT = 30_000_000
RATE = 16000
FORMATS = {".mp3": "mp3", ".wav": "wav", ".m4a": "mov"}


class Problem(Exception):
    def __init__(self, message, code=422):
        super().__init__(message)
        self.code = code


def check_size(size):
    if size > LIMIT:
        raise Problem("单个文件不能超过 30 MB（30,000,000 字节）", 413)
    if not size:
        raise Problem("文件为空")


def extension(name):
    ext = Path(name).suffix.lower()
    if ext not in FORMATS:
        raise Problem("仅支持 MP3、WAV、M4A", 415)
    return ext


def probe(path):
    if not path.is_file():
        raise Problem("找不到音频文件")
    check_size(path.stat().st_size)
    fmt = FORMATS[extension(path.name)]
    # Some mobile recorders label ADTS AAC as .mp3. Keep the demuxer whitelist
    # narrow and skip only a leading AAC configuration packet with no audio.
    extra = []
    if fmt == "mp3":
        with path.open("rb") as source:
            head = source.read(11)
        if len(head) >= 7 and head[0] == 255 and head[1] & 0xF6 == 0xF0:
            fmt = "aac"
            size = ((head[3] & 3) << 11) | (head[4] << 3) | (head[5] >> 5)
            if size == 9 and head[7:9] == bytes.fromhex("1190") and head[9:10] == b"\xff":
                extra = ["-skip_initial_bytes", "9"]
    args = ["-v", "error", "-protocol_whitelist", "file", "-format_whitelist", fmt,
            *extra, "-i", str(path.resolve())]
    try:
        result = subprocess.run(
            ["ffprobe", *args, "-show_entries",
             "stream=codec_type,codec_name:stream_disposition=attached_pic", "-of", "json"],
            capture_output=True, timeout=20, check=True,
        )
    except (subprocess.SubprocessError, ValueError) as exc:
        raise Problem("文件损坏或实际格式与扩展名不一致", 415) from exc
    streams = json.loads(result.stdout).get("streams", [])
    audio = [s for s in streams if s["codec_type"] == "audio"]
    video = any(s["codec_type"] == "video" and not s["disposition"]["attached_pic"]
                for s in streams)
    if not audio or video or (fmt == "mp3" and audio[0]["codec_name"] != "mp3"):
        raise Problem("需要有效音频，不能包含视频轨道", 415)
    return args


def decode(path):
    """Bound memory even for low bitrate files. Prefer a quiet cut near 60 s."""
    args = probe(path)
    command = ["ffmpeg", "-nostdin", "-xerror", *args, "-map", "0:a:0", "-ac", "1",
               "-ar", str(RATE), "-f", "s16le", "pipe:1"]
    with subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as proc:
        try:
            pending = b""
            capacity = 60 * RATE * 2
            while True:
                data = pending + proc.stdout.read(capacity - len(pending))
                if not data:
                    break
                pcm = np.frombuffer(data, dtype="<i2").astype(np.float32) / 32768
                pending = b""
                if len(data) == capacity:
                    frames = pcm.reshape(-1, RATE // 10)
                    cut = (550 + np.argmin((frames[550:595] ** 2).mean(1))) * (RATE // 10)
                    pending = data[cut * 2:]
                    pcm = pcm[:cut]
                yield pcm
            if proc.wait():
                raise Problem("音频解码失败，请检查文件是否完整")
        finally:
            if proc.poll() is None:
                proc.kill()
