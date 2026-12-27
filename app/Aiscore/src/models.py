"""Local inference only. The explicit setup command is the sole download path."""
import os
from pathlib import Path

ASR = "speech_seaco_paraformer_large_asr_nat-zh-cn-16k-common-vocab8404-pytorch"
VAD = "speech_fsmn_vad_zh-cn-16k-common-pytorch"
ROOT = Path(os.environ.get("STORY_MODELS", "~/.cache/modelscope/hub/models/iic")).expanduser().resolve()


def ready(name):
    files = ["model.pt", "config.yaml", "configuration.json", "am.mvn"]
    if name == ASR:
        files.extend(["tokens.json", "seg_dict"])
    return all((ROOT / name / file).is_file() for file in files)


if __name__ == "__main__":
    for name in (VAD, ASR):
        if not ready(name):
            from modelscope import snapshot_download
            snapshot_download("iic/" + name, local_dir=str(ROOT / name))
        if not ready(name):
            raise SystemExit(f"模型不完整，请检查 {ROOT / name}")
        print(ROOT / name)
