import argparse
import contextlib
import json
import sys
from pathlib import Path

from .audio import Problem
from .scoring import evaluate, failure, render


def main():
    parser = argparse.ArgumentParser(description="中文故事语音评测")
    parser.add_argument("audio", type=Path, help="MP3、WAV 或 M4A，最大 30 MB")
    ref = parser.add_mutually_exclusive_group()
    ref.add_argument("--ref", default="", help="中文参考稿，留空为自由说")
    ref.add_argument("--ref-file", type=Path, help="UTF-8 参考稿")
    parser.add_argument("--coeff", type=float, default=2.0, help="苛刻度 1.0 到 4.0")
    parser.add_argument("--session", default="")
    parser.add_argument("--view", choices=["http", "sdk", "story"], default="http")
    args = parser.parse_args()
    try:
        with contextlib.redirect_stdout(sys.stderr):
            ref = args.ref_file.read_text(encoding="utf-8-sig") if args.ref_file else args.ref
            report = evaluate(args.audio, ref, args.coeff, args.session)
    except (Problem, OSError, UnicodeError) as exc:
        report = failure(str(exc), getattr(exc, "code", 500), args.session)
    except Exception as exc:
        print(repr(exc), file=sys.stderr)
        report = failure("本地推理异常，请检查模型和依赖", 500, args.session)
    print(json.dumps(render(report, args.view), ensure_ascii=False, indent=2))
    return int(report["Response"]["Status"] != "Finished")


if __name__ == "__main__":
    sys.exit(main())
