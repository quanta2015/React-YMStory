"""Local single-worker API for one file or ordered Base64 fragments."""
import base64
import binascii
import logging
import os
import time
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock
from typing import Literal
from uuid import uuid4

from fastapi import FastAPI, File, Form, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile as StarletteUpload
from starlette.exceptions import HTTPException
from starlette.formparsers import MultiPartException

from .audio import LIMIT, Problem, check_size, extension
from .scoring import evaluate, failure, render, validate

HERE = Path(__file__).resolve().parent
View = Literal["http", "sdk", "story"]


def error(request, status, message):
    body = failure(message, status, getattr(request.state, "session", ""))
    return JSONResponse(render(body, request.query_params.get("view")), status_code=status)


class BodyLimit:
    """Account for multipart headers or Base64; actual audio has a separate exact limit."""
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] != "POST":
            return await self.app(scope, receive, send)
        request = Request(scope)
        limit = (40_000_000 if scope["path"].rstrip("/") == "/v1/chunks" else LIMIT) + 200_000
        if int(request.headers.get("content-length", 0)) > limit:
            return await error(request, 413, "请求过大，音频上限为 30 MB")(scope, receive, send)
        remaining = limit

        async def limited():
            nonlocal remaining
            message = await receive()
            remaining -= len(message.get("body", b""))
            if remaining < 0:
                # Starlette closes any partially spooled form files on this exception.
                if "multipart" in request.headers.get("content-type", ""):
                    raise MultiPartException("BodyTooLarge")
                raise HTTPException(413, "BodyTooLarge")
            return message

        await self.app(scope, limited, send)


@asynccontextmanager
async def lifespan(app):
    app.state.ready = False
    if os.getenv("STORY_WARMUP") == "1":
        started = time.monotonic()
        result = await run_in_threadpool(evaluate, HERE.parent / "examples/story.mp3")
        if (result["Response"]["Status"] != "Finished"
                or "小兔子" not in result["Analysis"]["Transcript"]
                or not 0 < result["Work"]["score"] <= 100):
            raise RuntimeError("示例音频评测未通过")
        app.state.ready = True
        logging.getLogger("uvicorn.error").info("SOE warmup passed in %.2fs", time.monotonic() - started)
    try:
        yield
    finally:
        app.state.ready = False


app = FastAPI(title="中文故事语音评测", version="1.0", lifespan=lifespan)
app.add_middleware(BodyLimit)


@app.get("/readyz")
async def readiness():
    ready = getattr(app.state, "ready", False)
    return JSONResponse({"ready": ready, "pid": os.getpid()}, status_code=200 if ready else 503)


@app.exception_handler(Problem)
async def problem(request, exc):
    return error(request, exc.code, str(exc))


@app.exception_handler(HTTPException)
async def http_error(request, exc):
    if exc.detail == "BodyTooLarge":
        return error(request, 413, "请求过大，音频上限为 30 MB")
    return error(request, exc.status_code, str(exc.detail))


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    name = ".".join(map(str, exc.errors()[0]["loc"]))
    return error(request, 422, f"请检查字段 {name}")


@app.get("/", include_in_schema=False)
def index():
    return FileResponse(HERE / "index.html")


@app.get("/example.mp3", include_in_schema=False)
def example():
    return FileResponse(HERE.parent / "examples/story.mp3", media_type="audio/mpeg")


def process(data, suffix, reference, coeff, session, view):
    check_size(len(data))
    try:
        with TemporaryDirectory(prefix="story-soe-") as folder:
            path = Path(folder) / ("audio" + suffix)
            path.write_bytes(data)
            return render(evaluate(path, reference, coeff, session), view)
    except Problem:
        raise
    except Exception as exc:
        logging.exception("Local evaluation failed")
        raise Problem("本地评测失败，请检查 FFmpeg、模型和运行日志", 500) from exc


@app.post("/v1/evaluate")
async def upload(request: Request, file: UploadFile = File(...), RefText: str = Form(""),
                 ScoreCoeff: float = Form(2), SessionId: str = Form(""), view: View = "http"):
    request.state.session = SessionId or uuid4().hex
    if sum(isinstance(v, StarletteUpload) for _, v in (await request.form()).multi_items()) != 1:
        raise Problem("每次请只上传一个文件")
    suffix = extension(file.filename or "")
    if file.size is not None:
        check_size(file.size)
    return await run_in_threadpool(process, await file.read(LIMIT + 1), suffix, RefText, ScoreCoeff,
                                   request.state.session, view)


class Chunk(BaseModel):
    SessionId: str = Field(min_length=1, max_length=128)
    SeqId: int = Field(ge=1, le=3000)
    IsEnd: Literal[0, 1]
    UserVoiceData: str = Field(min_length=1)
    VoiceFileType: Literal[2, 3, "m4a"] = 3
    ServerType: Literal[1] = 1
    EvalMode: Literal[2, 3] = 3
    WorkMode: Literal[0] = 0
    VoiceEncodeType: Literal[1] = 1
    ScoreCoeff: float = 2
    RefText: str = ""


@dataclass
class Pending:
    settings: tuple
    next_seq: int = 1
    data: bytearray = field(default_factory=bytearray)
    touched: float = field(default_factory=time.monotonic)


class Sessions:
    def __init__(self):
        self.items = {}
        self.lock = Lock()

    def append(self, chunk, fragment):
        key = chunk.SessionId
        settings = (chunk.VoiceFileType, chunk.ScoreCoeff, chunk.RefText, chunk.EvalMode)
        with self.lock:
            now = time.monotonic()
            self.items = {k: v for k, v in self.items.items() if now - v.touched < 300}
            if key not in self.items and len(self.items) >= 8:
                raise Problem("正在上传的会话过多，请稍后重试", 429)
            item = self.items.get(key) or Pending(settings)
            if item.next_seq != chunk.SeqId or settings != item.settings:
                raise Problem(f"会话参数变更或顺序有误，期待第 {item.next_seq} 包", 409)
            if len(item.data) + len(fragment) > LIMIT:
                self.items.pop(key, None)
                raise Problem("分片累计超过 30 MB，已清除此会话", 413)
            item.data.extend(fragment)
            if chunk.IsEnd:
                self.items.pop(key, None)
                return item.data
            item.next_seq += 1
            item.touched = now
            self.items[key] = item
            return None


sessions = Sessions()


@app.post("/v1/chunks")
def chunks(request: Request, chunk: Chunk, view: View = "http"):
    request.state.session = chunk.SessionId
    cleaned = validate(chunk.RefText, chunk.ScoreCoeff, chunk.SessionId)
    if bool(cleaned) != (chunk.EvalMode == 2):
        raise Problem("自由说使用 EvalMode=3 且不传稿，有稿时使用 EvalMode=2")
    try:
        fragment = base64.b64decode(chunk.UserVoiceData, validate=True)
    except (ValueError, binascii.Error) as exc:
        raise Problem("UserVoiceData 必须是完整的 Base64 分片") from exc
    data = sessions.append(chunk, fragment)
    if data is None:
        pending = dict(Status="Evaluating", RequestId=str(uuid4()), SessionId=chunk.SessionId,
                       PronAccuracy=-1, PronCompletion=-1, PronFluency=-1,
                       Words=[], SentenceInfoSet=[])
        return render({"Response": pending}, view)
    suffix = {2: ".wav", 3: ".mp3", "m4a": ".m4a"}[chunk.VoiceFileType]
    return process(data, suffix, chunk.RefText, chunk.ScoreCoeff, chunk.SessionId, view)
