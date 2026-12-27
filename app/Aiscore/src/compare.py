"""Pair two complete batch runs by exact input filename and verify comparable inputs."""
import argparse
import csv
import json
from itertools import combinations
from pathlib import Path
from statistics import mean, pstdev, median


def read_run(folder):
    data = {}
    with (folder / "summary.csv").open(encoding="utf-8-sig") as stream:
        rows = csv.reader(stream)
        next(rows)
        for row in rows:
            number, name, status = row[:3]
            if status != "Finished" or name in data:
                raise ValueError(f"未成功或重复的录音 {name}")
            r = json.loads((folder / f"{int(number):03d}.json").read_text(encoding="utf8"))
            work = r["Work"]
            if (r["Response"]["Status"] != status or work["score"] != float(row[13])
                    or round(work["fyjzd"] + work["fylld"] + work["yydc"], 2) != work["score"]):
                raise ValueError(f"汇总与明细不符 {name}")
            data[name] = (int(number), r)
    return data


def stats(xs):
    gaps = [round(abs(a-b), 2) for a,b in combinations(xs, 2)]
    return dict(mean=mean(xs), lo=min(xs), hi=max(xs), sd=pstdev(xs),
                spread=max(xs)-min(xs), pairs=len(gaps), close=sum(g<1 for g in gaps),
                median=median(gaps))


def compare(before, after, out):
    old, new = read_run(before), read_run(after)
    if old.keys() != new.keys() or len(old) < 2:
        raise ValueError("两次批测文件不一致，或文件不足两个")
    pairs = []
    for name, (num, previous) in old.items():
        _, current = new[name]
        a, b = previous["Analysis"], current["Analysis"]
        if (any(a[k] != b[k] for k in ["DurationMs", "ScoreCoeff", "Transcript"])
                or previous["Response"]["Words"] != current["Response"]["Words"]
                or b["ScoringVersion"] != "story-v2"):
            raise ValueError(f"两次评测的输入、识别明细或版本不符合对比条件 {name}")
        info, flow, mod = b["Clarity"], b["Flow"], b["Modulation"]
        pairs.append(dict(id=num, name=name, old=previous["Work"], new=current["Work"],
                          duration=b["DurationMs"]/1000, coeff=b["ScoreCoeff"],
                          tail=info["LowestDecileMean"], low=info["Below70Pct"],
                          pauses=len(b["LongPauses"]), short=flow["ShortRuns"],
                          excess=flow["ExcessPauseMs"]/1000,
                          pitch=mod.get("MedianPitchSpanSt"), level=mod.get("MedianLevelSpanDb"),
                          method=b["SuggestedMethod"]))
    out.mkdir(parents=True, exist_ok=True)
    with (out / "comparison.csv").open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["序号","文件","时长(秒)","苛刻度","原总分","新总分","变化","原准确度/50",
                         "新准确度/50","原流利度/30","新流利度/30","原建议分/20","新第三项/20",
                         "最低一成字均分","低于70的字(%)","停顿≥1秒次数","超出0.5秒的累计时长(秒)",
                         "短片段数","局部音高跨度(半音)","局部音量跨度(dB)","第三项计算方式"])
        for x in pairs:
            a,b = x["old"], x["new"]
            writer.writerow([x["id"], x["name"], x["duration"], x["coeff"], a["score"], b["score"],
                             round(b["score"]-a["score"], 2), a["fyjzd"], b["fyjzd"], a["fylld"],
                             b["fylld"], a["yydc"], b["yydc"], x["tail"], x["low"], x["pauses"],
                             x["excess"], x["short"], x["pitch"], x["level"], x["method"]])
    summary = {k:stats([x[k]["score"] for x in pairs]) for k in ["old","new"]}
    template = Path(__file__).with_name("comparison.html").read_text(encoding="utf8")
    payload = json.dumps(dict(rows=pairs, stats=summary), ensure_ascii=False).replace("<", r"\u003c")
    (out / "comparison.html").write_text(template.replace("__DATA__",payload),encoding="utf8")
    print(summary)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("before", type=Path)
    parser.add_argument("after", type=Path)
    parser.add_argument("--out", type=Path, default=Path("reports"))
    args = parser.parse_args()
    compare(args.before, args.after, args.out)
