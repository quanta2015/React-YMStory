"""Score a folder locally. Keep per-file results and a spreadsheet-friendly summary."""
import argparse
import csv
import json
import sys
from pathlib import Path

from .audio import FORMATS
from .scoring import evaluate, failure, validate


def main():
    parser = argparse.ArgumentParser(description="批量评测中文故事")
    parser.add_argument("directory", type=Path)
    parser.add_argument("--out", type=Path, default=Path("reports/v2"))
    parser.add_argument("--coeff", type=float, default=2.0)
    args = parser.parse_args()
    validate("", args.coeff, "")
    paths = [p for p in sorted(args.directory.iterdir())
             if p.is_file() and p.suffix.lower() in FORMATS]
    if not paths:
        parser.error("未找到 MP3、WAV 或 M4A")
    args.out.mkdir(exist_ok=True, parents=True)
    failed = 0
    with (args.out / "summary.csv").open("w", encoding="utf-8-sig", newline="") as out:
        writer = csv.writer(out)
        writer.writerow(["序号", "文件", "状态", "时长(秒)", "识别字数", "长停顿次数", "苛刻度",
                         "准确度估计(100)", "流利度(1)", "建议分(100)", "fyjzd(50)", "fylld(30)",
                         "yydc(20)", "总分(100)", "错误"])
        for i, path in enumerate(paths, 1):
            try:
                report = evaluate(path, coeff=args.coeff)
            except Exception as exc:
                failed += 1
                report = failure(str(exc), getattr(exc, "code", 500))
            response = report["Response"]
            analysis, work = report.get("Analysis", {}), report.get("Work", {})
            error = response.get("Error", {}).get("Message", "")
            name = ("'" if path.name[0] in "=+-@\t\r" else "") + path.name
            writer.writerow([i, name, response["Status"], analysis.get("DurationMs", 0) / 1000,
                             len(analysis.get("Transcript", "")), len(analysis.get("LongPauses", [])),
                             args.coeff, response.get("PronAccuracy"), response.get("PronFluency"),
                             response.get("SuggestedScore"), work.get("fyjzd"), work.get("fylld"),
                             work.get("yydc"), work.get("score"), error])
            out.flush()
            (args.out / f"{i:03}.json").write_text(
                json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
            print(f"{i}/{len(paths)} {response['Status']} {work.get('score', error)}", flush=True)
    return int(bool(failed))


if __name__ == "__main__":
    sys.exit(main())
