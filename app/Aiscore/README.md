# 云美故事 · 本地中文语音评测

本目录提供[云美故事平台](../README.md)使用的 Python 语音评测服务，也可独立运行。识别、对齐和评分都在本机执行，使用已下载的 FunASR 中文模型，无需云端语音密钥。平台的 [Worker](../backend/worker.js) 通过 HTTP 发送无稿录音并保存结果。单独使用本页工具不会改动学生提交记录或排名。

## 在 macOS 上使用

首次使用请先[准备环境](#新环境)。如果服务尚未启动，双击 `启动评测.command`。打开[本地评测页](http://127.0.0.1:8765/)，选择示例或自己的录音，按需填写中文参考稿和评分苛刻度，点击“开始评测”。点击识别文字可以跳到相应片段，也可以保存完整 JSON。首次加载模型需要一些时间。

也可以在 `app/Aiscore/` 直接运行以下命令，依次体验无稿讲述、有稿朗读和目录批量评测。这三条命令都不依赖 HTTP 服务。

```bash
.venv/bin/python -m src examples/story.mp3 --view story
.venv/bin/python -m src examples/story.mp3 --ref-file examples/story.txt --coeff 2.0 --view sdk
.venv/bin/python -m src.batch examples --out reports/demo --coeff 2.0
```

批处理时将 `examples` 换成自己的音频目录。程序按文件名排序，在 `--out` 指定的目录内写入 `summary.csv` 和逐条编号的 JSON，省略 `--out` 时写入 `reports/v2/`。重复运行会覆盖同名输出，另存一轮请更改输出目录。单条失败时继续处理其他文件，最终返回非零退出码。汇总表含原文件名，JSON 含识别文本和时间戳，应按录音的隐私要求保管。

## 新环境

使用 Python 3.11，系统 PATH 需要有 ffmpeg 和 ffprobe。在本目录执行以下命令。模型已存在时可略过下载。

```bash
python3.11 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m src.models
.venv/bin/python -m uvicorn src.api:app --host 127.0.0.1 --port 8765
```

生产部署设置 `STORY_WARMUP=1`，启动时用 `examples/story.mp3` 验证识别内容和评分，成功后 `GET /readyz` 返回 HTTP 200。开发模式保留按需加载，未执行启动自检时该接口返回 503。两个本地模型使用 PyTorch 文件映射与严格权重匹配，需保留完整的原始 ZIP 格式 checkpoint。更新模型文件时应先停止评分服务，避免原地覆盖正在映射的文件。

模型目录默认是 `~/.cache/modelscope/hub/models/iic`，可用 `STORY_MODELS` 指定其他目录。下载和运行须使用同一目录。选用 SeACo-Paraformer 中文识别模型和 FSMN-VAD，具体名称见 `src/models.py`。推理只加载本地模型。合成演示音频由 macOS Tingting 生成。

## 接口

每次只收一个 MP3、WAV 或 M4A，大小不超过 30,000,000 字节。程序先核验格式和音轨，拒绝视频、空文件和无可评测中文语音的录音。兼容本项目中以 .mp3 命名的 ADTS AAC，包含前导配置帧的情况。FFmpeg 以 16 kHz 单声道解码，分段处理长录音。

```bash
curl -sS 'http://127.0.0.1:8765/v1/evaluate?view=story' \
  -F 'file=@examples/story.mp3' -F 'ScoreCoeff=2.0' -F 'SessionId=local-001'
```

`POST /v1/evaluate` 接受 multipart 文件字段 `file`，可选 `SessionId`、`ScoreCoeff`、`RefText`。无稿按中文自由说计算。参考稿请使用简体中文，标点会被忽略，数字和英文先改写为中文读音。最多 30000 个字符。会话标识允许字母、数字、下划线、连字符，最多 128 位。

| view / --view | 结果 |
| --- | --- |
| http（默认） | 外层为 Response |
| sdk | 顶层直接是 Status、PronAccuracy、PronFluency、SuggestedScore 等字段 |
| story | Response 加上 Work 加权分数和 Analysis 转写、长停顿、音高跨度等 |

`POST /v1/chunks?view=sdk` 接收按序发送的 JSON 分片。下例将整份文件编码为 Base64，再按每片 100000 个字符切分。平台 Worker 使用上面的整文件接口。

```python
import base64
from pathlib import Path
from uuid import uuid4
import httpx

data = base64.b64encode(Path("examples/story.mp3").read_bytes()).decode("ascii")
session = uuid4().hex
with httpx.Client(base_url="http://127.0.0.1:8765", timeout=600, trust_env=False) as client:
    for offset in range(0, len(data), 100000):
        payload = dict(SeqId=offset // 100000 + 1, IsEnd=int(offset + 100000 >= len(data)),
                       VoiceFileType=3, VoiceEncodeType=1, SessionId=session,
                       UserVoiceData=data[offset:offset + 100000], WorkMode=0,
                       EvalMode=3, ServerType=1, ScoreCoeff=2.0, RefText="")
        reply = client.post("/v1/chunks?view=sdk", json=payload)
        reply.raise_for_status()
        result = reply.json()
        if result["Status"] == "Finished":
            print(result["PronAccuracy"], result["PronFluency"], result["SuggestedScore"])
```

- 分片须能单独 Base64 解码。序号从 1 连续递增，最多 3000 包，累计解码后最大 30 MB。同一会话各片的设置保持一致。每份新录音使用新 SessionId。
- VoiceFileType 取 3 表示 MP3，2 表示 WAV，字符串 `"m4a"` 是本地扩展。中文 ServerType 固定为 1。EvalMode 取 3 表示无稿，2 表示有稿。
- 中间包返回 Evaluating，无有效分数。末包收齐后同步评测，只有 Finished 可计分。失败时读取 Error.Message。超限返回 413，格式错误 415，顺序错误 409，录音或参数无效 422。
- 同一进程通过[识别锁](src/recognition.py)串行执行推理。[分片接口](src/api.py)在进程内最多保留 8 个未结束的上传会话。分片闲置 5 分钟后失效，下一次收到分片时清理。重启会丢失未完成会话。服务没有登录鉴权，请只在本机使用。

## 如何解读分数

响应字段命名参考[腾讯云接口说明](https://cloud.tencent.com/document/product/884/32605)。[分数和逐字结果](src/scoring.py)均由本地程序计算，未经腾讯云或人工标注分数校准。

### 无稿故事的有效性检查

整文件、分片末包和批量评测都先识别再检查。至少识别出 30 个汉字，识别字对应的时间区间合并后需达到 5 秒。静音和字间停顿不计入。全文至少有 10 种不同汉字，连续四字组合去重后的数量应达到组合总数的 35%。例如，反复念同一句话，即使录制时间足够也可能被拒评。故事中的少量反复和正常的问候开场可以保留。

不满足条件时返回 HTTP 422、Response.Status=Failed 和 Error.Message，不返回 Work 或任何分数。通过时，Analysis.StoryEvidence 包含识别字数、对齐时长、不同汉字数和四字组合去重比例。规则位于 `src/eligibility.py`，只过滤明显试音和重复内容，不能确认语义上一定是故事。有稿跟读允许短句。

### 自由说 story-v2

无稿使用固定的单录音规则。姓名、年级、文件名和同批次其他录音的分数都不参与计算。ScoreCoeff 范围 1 到 4，默认 2，指数 e = 0.8 + 0.2 × (ScoreCoeff − 1)。三项按原项目方式加权，每项四舍五入到两位再求和，负数按零处理。保留低分，无随机保底。

1. **发音准确度估计（50 分）**。每字先取 100 × 识别置信度的 e 次方。长录音的 PronAccuracy 取全部字平均分和最低 10% 字平均分各一半。最低一成向上取整，少于 100 字时其权重按字数除以 100 缩减，余下权重归全篇均值。Analysis.Clarity 展示均值、低分字均值和低于 70 分的字占比。模型子词与字无法对齐时使用该段的平均置信度。识别困难可能来自专名、口音和背景声，低置信度应回听确认。无稿无法判断原文漏读或可靠诊断音素错误。
2. **流利度（30 分）**。首尾识别字之间，统计每次停顿超过 0.5 秒的部分之和 A，超过 1.5 秒的部分之和 B。有效时长 T 为总跨度减 A。两个至少半秒的停顿之间若只有 1、2、3 个字，分别计入 1、2/3、1/3 的短片段权重，合计为 F。字数为 N，有效字速 r = N/T。PronFluency 取 `[min(1, r/2.2, 6.5/r) × exp(−1.8 × (A+B)/T − 8 × F/N)]^e`。Analysis.Flow 保存各项指标，LongPauses 列出 1 秒及以上的停顿。短对白和戏剧性停顿也可能被扣分。
3. **声音起伏（20 分）**。无稿模式的 SuggestedScore 改为本地声音起伏分，PronCompletion 仍为 −1。逐字提取有声音高的中位数（半音）和音量（dBFS），至少需要 3 帧有效音高。按 0.7 秒间隔或 12 字切窗，保留至少 5 个有效字的窗。取每窗第 90 与第 10 百分位的差，再取各窗中位数 P、L。分数为 `100 × [0.75 × min(1, P/10) + 0.25 × min(1, L/10)]^e`。无可用窗或有效音高覆盖不足一半字时，取 PronAccuracy 作为第三项。Analysis.SuggestedMethod 记录 modulation 或 confidence_fallback。局部变化受声调和设备压缩影响，不能直接判定情感表达是否恰当。

SentenceInfoSet 以 0.5 秒及以上停顿分段，局部分数独立计算。简短片段可能使用回退值。整体分数根据全篇重新计算。PhoneInfos 为空，Tone 为 null。字段名和权重保持不变，fyjzd、fylld、yydc 分别为 PronAccuracy × 0.5、PronFluency × 30、SuggestedScore × 0.2。

### 有稿朗读 guided-v1

沿用原规则，以带调拼音对齐，同音同调算匹配。MatchTag 依次为 0 匹配、1 增读、2 漏读、3 疑似错读。增读和错读计零，漏读不参与准确度均值。完全不匹配时准确度为 −1。完整度为匹配字数除以原文字数。建议分为准确度乘以完整度再乘以（2 − 完整度），最低为零。流利度根据有效语速和有效时长占比计算。时间戳以毫秒计，漏读记为 −1。多音字和变调可能造成误判。

### 比较两轮批量评测

仓库不包含本地生成的 `reports/`。对同一批至少两份录音分别运行两轮批量评测，保存到 `reports/baseline` 和 `reports/v2`，第二轮使用 `story-v2`。所有录音都需评测成功。以下命令核对两轮的文件名、苛刻度、时长、转写和逐字结果，在本地生成交互对比页 `reports/comparison.html` 与逐项表格 `reports/comparison.csv`。

```bash
.venv/bin/python -m src.compare reports/baseline reports/v2
```

项目早期的两轮复测均为中文自由说、苛刻度 2.0。10 份录音的平均分从 90.01 降至 80.57，总体标准差从 0.70 增至 2.68。45 对录音中，绝对分差的中位数从 0.85 分升至 2.62 分。新旧量表不可混排。规则是根据这批录音的分布设计的，尚未用独立样本做人工盲评验证。正式排名前应核对不同年龄、设备和背景噪声下的偏差。

## 验证

```bash
.venv/bin/python -m unittest discover -s tests -v
STORY_INTEGRATION=1 .venv/bin/python -m unittest discover -s tests -v
```

第二条会实际加载模型，对比整文件上传和 Base64 分片返回的分数与逐字结果。第一条略过需要本地模型的用例。
