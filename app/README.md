# 云美故事 · 中文故事讲演评分系统

云美故事（YMStory）用于杭州市余杭区云会小学的故事讲演活动。学生提交一份中文故事录音，系统在本机识别语音、计算分项成绩和总分。班主任可回听原音并核对班级排名，管理员可跨校查询、重评和导出选手名单。

**活动组织**　[角色与权限](#角色与权限) · [名单与账号](#名单与账号) · [作品提交与处理](#作品提交与处理) · [评分规则](#评分规则) · [排名与导出](#排名与导出)

**开发与运维**　[本地启动](#本地启动) · [示例演练](#示例演练) · [架构与数据](#架构与数据) · [接口索引](#接口索引) · [测试与验证](#测试与验证) · [生产部署](#生产部署) · [常见问题](#常见问题)

> **每个学生账号只能保留一份提交。** 评分失败也会占用提交资格。要保留录音并重新计算，选“重新评分”。要让学生更换录音，选“允许重传”或“重置提交资格”。后者会删除原记录并尝试删除录音文件。

## 角色与权限

统一从 `/login` 登录，系统按账号角色进入对应工作台。登录页和学生页支持暂停动画，并跟随系统的减少动态效果设置。学生和教师账号由管理员导入。

| 角色与页面 | 可以做什么 | 数据范围 |
| --- | --- | --- |
| 学生 `/student` | 填写作品名称，现场录音或选择文件，试听、提交，查看状态、分项、总分和当前班级排名 | 本人作品和班级已评分人数、总人数。提交后无法通过音频接口回听 |
| 班主任 `/teacher` | 切换班级、刷新名单、查看平均分和最高分，回听录音、查看转写、允许重传、导出 Excel | 仅限当前绑定的班级。未指定班级时默认选择所带的第一个班 |
| 管理员 `/admin/import` | 下载模板、导入师生、查看失败行、导出初始密码表、核对班级关联 | 所有学校 |
| 管理员 `/admin/scores` | 筛选成绩、试听与复核、单条或批量重评、重置提交资格、比较班级、导出成绩与选手名单 | 所有学校，默认管理首页 |
| 管理员 `/admin/users` | 按角色和姓名或用户名查找账号，启用、禁用、重置密码、删除教师或批量删除学生 | 所有学校，不能禁用当前登录的管理员 |

班主任和管理员可用原密码修改自己的密码，学生忘记密码需联系管理员。自助修改和管理员重置的新密码至少 6 位。

## 本地启动

本节命令适用于 macOS 或 Linux，均从**仓库根目录**运行。先准备以下环境。

- Node.js 20 或更高版本和 npm。最低版本取自[前端锁文件](frontend/package-lock.json)中 React Router 的要求。
- 已启动的 MySQL 8，支持 `utf8mb4_0900_ai_ci` 排序规则。
- Python 3.11（含 `venv`），以及能从 `PATH` 找到的 `ffmpeg` 和 `ffprobe`。

### 1. 安装依赖并准备配置

```bash
npm --prefix app/backend ci
npm --prefix app/frontend ci
test -f app/backend/.env || cp app/backend/.env.example app/backend/.env
chmod 600 app/backend/.env
```

编辑 `app/backend/.env`。**把模板中的 `PORT=3001` 改为 `PORT=3101`**。[Vite](frontend/vite.config.js) 将 `/api` 转发到 `127.0.0.1:3101`，后端未配置端口时会监听 `3001`。

| 设置 | 配置说明 |
| --- | --- |
| `DB_HOST`、`DB_PORT`、`DB_USER`、`DB_PASSWORD`、`DB_NAME` | 默认连接 `127.0.0.1:3306`，库名 `ym_story`。开发使用单独的库，初始化账号需要建库、建表及补列权限 |
| `JWT_SECRET`、`JWT_EXPIRES_IN` | 用 `openssl rand -hex 32` 生成独立密钥并替换占位值。服务启动要求至少 8 个字符，登录凭证默认有效 12 小时 |
| `DEFAULT_ADMIN_USER`、`DEFAULT_ADMIN_PASS` | 首次建库前设置管理员用户名和密码。用户名默认 `admin`，请替换模板密码 |
| `DEFAULT_IMPORT_PASSWORD` | 新建师生账号且表格密码为空时使用的统一密码。代码默认 `123456`，正式导入建议为每个账号单独填写密码 |
| `SOE_API_URL`、`SOE_SCORE_COEFF`、`SOE_TIMEOUT_MS` | 评分服务根地址默认 `http://127.0.0.1:8765`，评分系数默认 `2.0`，单次请求超时默认 `180000` 毫秒 |
| `WORKER_POLL_MS`、`DB_CONNECTION_LIMIT` | Worker 空闲轮询间隔默认 `2000` 毫秒，最低 `500` 毫秒。数据库连接池默认每进程最多 20 个连接 |

保存配置后初始化数据库，并准备本地模型。首次下载依赖和模型需要联网。模型文件齐全后，推理可离线进行。

```bash
npm --prefix app/backend run init-db
(
  cd app/Aiscore || exit 1
  python3.11 -m venv .venv
  .venv/bin/python -m pip install -r requirements.txt
  .venv/bin/python -m src.models
)
```

[初始化脚本](backend/scripts/init-db.js) 创建缺失的库、五张表和默认学校，为旧的提交表补充 `work_title` 列。仅当配置的用户名不存在时才创建管理员。重复运行不会更新已有账号的密码或角色。

模型默认存放在 `~/.cache/modelscope/hub/models/iic`。自定义目录时，在下载和启动评分服务的终端设置相同的 `STORY_MODELS` 环境变量。

### 2. 启动四个进程

先在终端一启动 Aiscore。`STORY_WARMUP=1` 会用示例录音执行真实推理，自检通过后才对外响应就绪检查。

```bash
(cd app/Aiscore && STORY_WARMUP=1 .venv/bin/python -m uvicorn src.api:app --host 127.0.0.1 --port 8765)
```

在另外三个终端分别运行以下命令。先确认评分服务就绪，再启动 Worker。

| 终端 | 命令 | 用途 |
| --- | --- | --- |
| 二 | `npm --prefix app/backend start` | Express API |
| 三 | `npm --prefix app/backend run worker` | 消费评分队列 |
| 四 | `npm --prefix app/frontend run dev -- --host 127.0.0.1` | Vite 开发服务器 |

```bash
curl -fsS http://127.0.0.1:8765/readyz
curl -fsS http://127.0.0.1:3101/api/health
curl -fsS http://127.0.0.1:5173/api/health
```

第一条应返回 `"ready":true` 和模型进程 PID，后两条应返回 `"status":"ok"`。第三条经过 Vite 代理。打开 [登录页](http://127.0.0.1:5173/login)，端口被占用时以 Vite 输出的地址为准。

## 示例演练

在空的开发库中，用随附文件验证一次完整流程。切换角色前先退出当前账号。

1. 用初始化时设置的管理员账号登录，进入“人员与班级导入”，先后上传 [测试学生名单](test-data/测试学生名单.xlsx) 和 [测试教师名单](test-data/测试教师名单.xlsx)。应新增 10 名学生、3 名教师，关联云美实验小学的 3 个班级。每次导入后可立即导出本次初始密码表。
2. 选择三年级二班的一名学生，按名单或本次密码表登录。填写作品名，切换到文件上传，试听并提交[示例故事](Aiscore/examples/story.mp3)。等待页面显示总分、三项分数和班级排名。
3. 用该班班主任账号登录。若只有这名学生提交并完成评分，应看到全班 3 人、已评 1 人、未提交 2 人。回听作品，核对转写和本班 Excel。
4. 回到管理员的“成绩查询与导出”，点击班级名称查看排名，再选“一键导出全部学校成绩”。上述条件下，成绩表有 10 名学生，选手名单有 1 人。

## 名单与账号

### Excel 如何导入

在“人员与班级导入”下载模板，删除示例行后填写。支持 `.xlsx` 和 `.xls`，文件大小限制为 10 MiB。系统只读取第一个工作表，第一行是表头，跳过空行。建议把学号、工号和密码列设为文本，保留前导零。

| 名单 | 必填列 | 可选列 | 填写示例 |
| --- | --- | --- | --- |
| 学生 | 年级、班级、姓名、用户名（可用学号） | 学校名称、密码、性别 | 年级填 `三年级` 或 `3`，班级填 `1班` 或 `1` |
| 班主任 | 姓名、用户名（可用工号）、管理班级 | 学校名称、密码、性别 | 同校多班写在一行，如 `3-1、三年级二班`。单班也可分列填写“年级”和“班号” |

[导入服务](backend/services/importService.js)接受 1–12 年级和 1–99 班。班级统计的年级筛选和批量删除学生只接受 1–6 年级。教师的管理班级会去重，任一班级无法解析时整行失败。

缺少必填表头会拒绝整份文件。通过表头检查后，每行单独提交事务，某行失败不会回滚其他成功行。导入报告给出新增、更新、失败数量和出错行号。

### 重复导入如何处理

- **学校和班级**按需创建。校名留空归入“默认学校”。双陈、西山两个校区的全称按 [校名映射](backend/utils/schoolUtil.js) 归一。学校、年级和班号共同确定班级，同名班级可分属不同学校。
- **用户名全库唯一**。角色冲突时拒绝该行。角色相同时，即使学校不同也会更新原账号。若不同学校使用相同学号，请提前分配不同的登录名。
- **密码留空**时，新账号使用 `DEFAULT_IMPORT_PASSWORD`，已有账号保留原密码。填写密码会覆盖已有密码。导入页提示的是默认值，若管理员改过配置，以本次初始密码表为准。该表只包含本次新增且未填密码的账号，请在刷新或下次导入前导出并妥善保管。
- **学生调班或转校**会同步修改提交记录的学校、年级和班号，保留原成绩、文件路径与已用的提交资格。原始录音不会随调班移动。
- **班主任重导**会用该行的全部管理班级替换旧绑定。同一教师分成多行时，以最后成功的一行为准。一个班可以关联多名教师。

### 禁用和删除的影响

| 操作 | 确认与影响 |
| --- | --- |
| 禁用账号 | 保留账号和作品，后续受保护的请求会被拒绝。禁用学生从成绩名单、人数、均分、排名和成绩导出中排除，重新启用后恢复 |
| 删除教师 | 输入教师用户名确认。移除该账号及任教关系，保留班级、学生、作品和成绩 |
| 批量删除学生 | 指定学校和年级，可选班号。先预览人数及作品数，再输入人数确认。服务端复核学生 ID 列表及范围，名单变化或有作品正在评分时拒绝执行 |

**批量删除包含禁用学生。** 删除账号会级联删除数据库中的提交和成绩记录，磁盘原音频仍保留。操作前应备份数据库和录音，并按学校的数据保留要求处理留存文件。

## 作品提交与处理

学生可在“现场录音”和“上传音频”之间切换。作品名称去除首尾空白后须为 1–100 个字符。未填写时提交按钮不可用，点击“请先填写作品名称”可定位到输入框。“提交须知”列出录音和文件要求。

- **现场录音**需要 HTTPS 或本机安全环境及麦克风权限。支持暂停、继续、重录和音量指示。录音不足 5 秒需重录，录满 10 分钟自动停止，[浏览器录音器](frontend/src/utils/wavRecorder.js)生成 16 kHz、单声道、16 位 PCM WAV。
- **上传音频文件**支持点击选择和拖放单个 MP3、WAV 或 M4A，大小上限为 30,000,000 字节。浏览器能读到时长时会拦截不足 5 秒的文件。10 分钟上限仅针对现场录音。

两种方式都能在提交前试听。切换时保留本页的两份草稿，刷新页面会丢失草稿。开启麦克风、录音、暂停或上传期间无法切换。点击“确认提交故事音频”时只发送当前选中的音频。

上传接口先检查作品名、文件后缀、大小和空文件。成功写入提交记录后返回 HTTP `201`。[学生页](frontend/src/pages/StudentPage.jsx)在排队和评分期间每 3 秒查询一次，上传报错时也会核对提交状态。实际格式、音轨和语音内容由评分服务继续检查，所以已上传的文件仍可能无法计分。

| 状态 | 含义与后续处理 |
| --- | --- |
| `not_submitted` | 查询时没有对应提交记录，可以提交。数据库中没有这个状态值 |
| `pending` | 录音已保存，等待 Worker 领取。再次提交返回 `409` |
| `scoring` | Worker 已领取任务。此时跳过重评，拒绝重置提交资格 |
| `completed` | 结果已写回，学生看到总分、分项和当前班级排名。其他同学评分后可刷新查看最新名次 |
| `failed` | 无有效成绩，不参与排名。学生只看到已知录音问题或通用提示，班主任和管理员可悬停失败状态查看原因 |

### 什么时候重评，什么时候重传

| 场景 | 操作人和操作 | 对原记录的影响 |
| --- | --- | --- |
| 服务超时、模型恢复、评分规则更新 | 管理员在成绩列表点“重新评分”或勾选后批量重评。全选仅覆盖当前页可操作记录 | 保留原音频、作品名和提交时间，清空旧分数、转写、分析、错误和评分时间，回到 `pending` |
| 选错文件、录音损坏、内容太短或重复 | 本班班主任点“允许重传”，或管理员点“重置提交资格”，确认后让学生刷新 | 删除提交和成绩，尝试移除原音频。学生可重新提交一次 |

失败记录不会自动重试。系统按学生账号限制提交次数，不区分比赛场次，也不保留重评前的分数。更换评分规则前请留存本轮结果，并对需要同场比较的作品采用相同规则。

## 评分规则

平台使用无稿讲述模式 `story-v2`。Worker 向本机 `POST /v1/evaluate?view=story` 发送文件、空的 `RefText`、`SessionId=sub_<提交ID>` 和 `ScoreCoeff`（范围 1–4，默认 2）。作品名、学生姓名、年级和其他人的分数都不参与打分。

[音频处理](Aiscore/src/audio.py) 先用 ffprobe 核验音轨，拒绝视频和损坏文件，再用 FFmpeg 解码为 16 kHz 单声道。FSMN-VAD 切分语音，SeACo-Paraformer 识别中文，程序提取逐字时间、识别置信度、音高和音量。

**无稿有效性检查**要求同时满足以下四项。录音总时长包含静音，不能直接代替有效语音时长。

- 至少识别出 30 个汉字。
- 至少包含 10 种不同的汉字。
- 合并每个识别字对应的时间区间后，有效语音至少 5 秒。
- 滑动截取连续四字组合，去重后的组合数至少占全部组合的 35%。

未通过[内容检查](Aiscore/src/eligibility.py)时，评分服务返回 `422`，Worker 将提交记为 `failed`。通过后，各分项按下表加权，负值按零计，每项先四舍五入到两位小数，再相加得到百分制总分 `Work.score`。

| 页面分项 | 加权字段与计算 | 模型依据 |
| --- | --- | --- |
| 发音准确度，50 分 | `fyjzd = PronAccuracy × 0.5` | 综合全篇识别置信度和最低一成字的表现，短录音降低低分字的权重 |
| 讲述流利度，30 分 | `fylld = PronFluency × 30` | 原始值为 0–1，考虑有效语速、长停顿和被停顿切开的短片段 |
| 综合表达，20 分 | `yydc = SuggestedScore × 0.2` | 评估局部音高与音量起伏。有效音高不足时使用准确度估计作为第三项原始值 |

语音识别会受口音、设备和噪声影响，故事中的戏剧性停顿也可能降低流利度。无稿评分无法核对原文漏读、判断故事情节或验证情感表达是否恰当。对临界名次和异常低分，建议回听录音后再决定。

[Aiscore 独立工具](Aiscore/README.md) 还支持本地网页逐字回听、完整 JSON 下载、有稿朗读 `guided-v1`、Base64 分片、命令行批量评测和两轮结果对比。这些独立评测不会写入比赛数据库。

## 排名与导出

班级名单包含启用且未提交的学生。**已提交**包括排队中、评分中、已评分和评分失败。**已评分**要求 `completed` 且总分有效。完成率等于已评分人数除以启用学生人数。均分、最高分、最低分只统计已评分学生。

| 名次 | 比较范围 | 筛选的影响 |
| --- | --- | --- |
| 班级排名 `class_rank` | 同学校、同年级、同班号的已评分学生 | 先排名再筛选和分页 |
| 个人排名 `school_rank` | 同一学校所有年级的已评分学生 | 先排名再筛选和分页，各校独立计算 |
| 班均排名 | 对符合统计条件的班级，按保留两位小数的均分降序排名。无成绩的班级保留但无名次 | 统计页按当前选中的学校和年级比较。点开班级详情后，顶部显示该班在本校全部班级中的均分排名 |

[个人排名](backend/utils/rankingUtil.js)和[班均排名](backend/services/classStatisticsService.js)均采用并列后跳号的规则。例如 95、90、90、86 分对应第 1、2、2、4 名。未评分学生没有名次，班级排名详情将其列在末尾。班级统计图对比当前页的班均分与班内个人最高分，点击柱形或班级名称可查看全班排名。

| Excel 入口 | 导出内容 |
| --- | --- |
| 班主任“导出本班成绩 Excel” | 当前所带班级的完整名单、状态、作品名、总分、分项、班级排名和时间 |
| 管理员“导出筛选成绩 Excel” | 按表头的学校、班级、姓名或用户名、状态组合筛选，导出所有匹配行，保留原班级和校内个人排名 |
| 管理员“一键导出全部学校成绩” | 忽略当前筛选和分页，从完整班级列表逐校取数，每校生成成绩表和选手名单两张工作表。按年级、班号和班内名次排列，全部成功后下载一个工作簿 |

**选手按班级排名 1–5 入选**，包括并列第 5 名。例如某班名次为 `1、2、3、4、5、5、7`，会导出 6 名选手。人数不足 5 人的班级只列出已有名次的学生。名单由[前端导出模块](frontend/src/utils/schoolExport.js)生成，依赖[后端成绩表](backend/services/adminService.js)的中文表头。

## 架构与数据

```mermaid
flowchart LR
    Browser["浏览器"] --> Dev["开发环境 Vite 5173"]
    Browser --> Prod["生产环境 Nginx 443"]
    Dev -->|/api| API["Express API<br/>开发 3101 / 生产 8088"]
    Prod -->|页面和 API| API
    API <-->|读写业务数据| DB[("MySQL 8")]
    API <-->|保存和回放| Disk[("backend/uploads")]
    Worker["Node.js Worker"] <-->|领取任务和回写结果| DB
    Disk -->|读取录音| Worker
    Worker -->|上传整份文件| SOE["Aiscore 127.0.0.1:8765"]
    SOE -->|分数和转写| Worker
```

| 模块 | 技术与源码入口 |
| --- | --- |
| [前端](frontend/package.json) | React 18、Vite 5、Ant Design 5、React Router 7、Axios。由 [App.jsx](frontend/src/App.jsx) 分配页面，[Three.js 场景](frontend/src/components/story/StoryStage.jsx)支持静态插画回退，[Chart.js 图表](frontend/src/components/ClassComparisonChart.jsx)展示班级对比 |
| [后端](backend/package.json) | Node.js、Express 5、mysql2、Multer、xlsx。[server.js](backend/server.js) 装配路由，[中间件](backend/middleware/)校验身份和角色，[服务层](backend/services/)负责事务和业务规则 |
| [评分队列](backend/worker.js) | 以 MySQL 提交表为队列，[任务处理](backend/services/scoringWorkerService.js)和 [HTTP 客户端](backend/services/scoringClient.js)独立于 Web 进程运行 |
| [语音模型](Aiscore/requirements.txt) | Python、FastAPI、Uvicorn、FunASR 1.2.7、PyTorch 2.7、FFmpeg。参见[识别](Aiscore/src/recognition.py)、[无稿分项](Aiscore/src/delivery.py)和[结果组装](Aiscore/src/scoring.py) |

### 五张业务表

[建表 SQL](backend/sql/schema.sql) 使用 InnoDB 和 `utf8mb4_0900_ai_ci`。数据库保存评分结果，查询时按当前有效名单计算排名。

| 表 | 关键关系 |
| --- | --- |
| `story_schools` | 学校名唯一，`id=1` 为默认学校 |
| `story_users` | 三类账号共用一张表。学生按学校、年级、班号归班，`status=0` 启用，`1` 禁用 |
| `story_classes` | 学校、年级、班号联合唯一，班级代码如 `3-1`。接口中的 `classId` 使用班级表主键 |
| `story_teacher_classes` | 教师与班级多对多。服务端以此表校验班主任的查询、导出、试听和重传权限 |
| `story_submissions` | `student_id` 唯一，保存作品名、相对路径、状态、原始指标、加权分、转写、分析和完整响应 JSON 或错误原因 |

### 上传和队列如何配合

1. API 将文件暂存到 `backend/uploads/tmp/`，再移至 `backend/uploads/<school_id>/<grade>-<class_no>/`。数据库以 `stored_path` 定位文件。并发重复提交由唯一键拦截，插入失败时清理本次文件。
2. Worker 按 `submitted_at`、`id` 升序取最早的待评记录，只在状态仍为 `pending` 时改成 `scoring`。每次处理一条，完成后立即取下一条。
3. `NODE_ENV=production` 时，Worker 在领取前请求 `/readyz`，未就绪则保留排队状态。开发模式跳过此检查。已领取任务若超时、文件缺失或评测失败，会记录失败原因。
4. 评分成功要求 `Response.Status=Finished` 且 `Work.score` 能转为有效数值。Worker 回写分数、转写、分析和评分时间，学生页下一次轮询即可读到结果。

**同一数据库只运行一个 Worker。** 启动时会将全部 `scoring` 记录放回 `pending`，并行启动第二个实例可能重复处理进行中的任务。收到 `SIGINT` 或 `SIGTERM` 时，Worker 等当前任务结束并关闭连接池。API 与 Worker 必须连接同一数据库并访问同一份录音目录。

### 登录与音频访问

- [登录服务](backend/services/authService.js) 用带随机盐的 scrypt 校验密码。用户名不存在和密码错误均返回 `401`。同一用户名累计 5 次验证失败后锁定 60 秒，后续请求返回 `429`。成功登录清除计数，计数只保存在当前 API 进程内。
- [前端](frontend/src/context/AuthContext.jsx) 将 JWT 和用户信息保存在 `localStorage`，恢复会话时调用 `/api/auth/me`。受保护请求携带 `Authorization: Bearer <JWT>`，后端每次查库校验账号状态和角色。退出会清除本地凭证，修改密码不会自动撤销已签发的 JWT。
- [音频接口](backend/routes/audio.js) 供管理员和本班班主任使用。播放器先申请绑定用户和单份提交的 5 分钟票据，播放时再次校验权限。支持 HTTP Range 分段读取，拒绝 URL 中的 `?token=` 登录凭证。请勿将 `uploads/` 配置为公开静态目录。

## 接口索引

下表列出 [Express 路由](backend/routes/)，完整路径均以 `/api` 开头。除健康检查、登录和持票播放外需要 Bearer 凭证。上传使用 `multipart/form-data`，其他有请求体的接口使用 JSON。

| 方法与路径 | 角色 | 用途或参数 |
| --- | --- | --- |
| `GET /api/health` | 公开 | 执行 `SELECT 1`，数据库不可用时返回 `503` |
| `POST /api/auth/login` | 公开 | `username`、`password`，返回 `token` 与 `user` |
| `GET /api/auth/me` | 已登录 | 当前账号资料 |
| `POST /api/auth/change-password` | 管理员、班主任 | `oldPassword`、`newPassword` |
| `GET /api/student/submission` | 学生 | 本人提交状态、成绩、班级排名和人数 |
| `POST /api/student/submission` | 学生 | `work_title`、`file` |
| `GET /api/teacher/classes` | 班主任 | 所带班级 |
| `GET /api/teacher/scores` | 班主任 | 可传 `classId`，返回班级、统计和全班名单 |
| `GET /api/teacher/scores/export` | 班主任 | 按 `classId` 导出本班 Excel |
| `DELETE /api/teacher/submissions/:id` | 班主任 | 按提交 ID 允许本班学生重传 |
| `POST /api/audio/:submissionId/ticket` | 管理员、本班班主任 | 申请试听票据 |
| `GET /api/audio/:submissionId` | 管理员、本班班主任 | Bearer 或 `?ticket=…`，有效范围请求返回 `206` |

以下接口仅限管理员。

| 方法与路径 | 用途或参数 |
| --- | --- |
| `GET /api/admin/templates/students`、`GET /api/admin/templates/teachers` | 下载学生、教师模板 |
| `POST /api/admin/import/students`、`POST /api/admin/import/teachers` | 上传 `file`，返回导入报告和 `generatedAccounts` |
| `POST /api/admin/import/export-credentials` | 将报告的 `generatedAccounts` 数组作为请求字段 `accounts` 传入，生成 Excel |
| `GET /api/admin/classes`、`GET /api/admin/teachers` | 班级关联与人数汇总、启用教师列表 |
| `GET /api/admin/scores` | 成绩筛选和分页，返回 `total`、`page`、`pageSize` 和 `rows` |
| `GET /api/admin/scores/export` | 不分页。传 `scope=school` 和 `schoolId` 时导出该校全部成绩，忽略其余筛选条件 |
| `GET /api/admin/class-statistics` | 支持 `schoolId`、`grade`、`classId`、`teacherId`，返回班级统计与排名 |
| `GET /api/admin/classes/:id/rankings` | 班级详情和学生排名，`pageSize` 最大 100 |
| `POST /api/admin/submissions/rescore` | `submission_ids` 数组，返回入队数、跳过的评分中 ID 和未找到的 ID |
| `DELETE /api/admin/submissions/:id` | 按提交 ID 重置资格 |
| `GET /api/admin/users` | `role`、`keyword`、`classId` 和分页参数 |
| `PATCH /api/admin/users/:id/status` | `status` 为 `0` 或 `1` |
| `POST /api/admin/users/:id/reset-password` | `newPassword` |
| `DELETE /api/admin/teachers/:id` | 请求体 `confirmation` 为教师用户名 |
| `POST /api/admin/users/bulk-delete/preview` | `schoolId`、`grade`、可选 `classNo`，返回人数、作品数及 `fingerprint` |
| `POST /api/admin/users/bulk-delete` | 同一范围加 `fingerprint` 和字符串形式的确认人数 `confirmation` |

成绩页面使用 `schoolId`、`classId`、`student`、`status`。成绩接口还支持 `grade`、`classNo`、`teacherId`、`startTime`、`endTime`、`minScore`、`maxScore`。时间按提交时间过滤。`sortBy` 可选 `total_score` 或 `submitted_at`，`sortOrder` 可选 `asc` 或 `desc`，默认按总分降序。成绩与账号列表默认 `page=1`、`pageSize=20`，每页最多 200 条。

Aiscore 在独立端口提供 [FastAPI 接口](Aiscore/src/api.py)。`GET /` 打开本地评测页，`GET /example.mp3` 读取示例，`GET /readyz` 检查预热结果，`POST /v1/evaluate` 接收整份音频，`POST /v1/chunks` 接收有序分片。服务没有登录鉴权，仅绑定回环地址。

## 测试与验证

> **后端测试会清空测试库的五张业务表。** [测试助手](backend/tests/helpers/testDb.js) 读取 `DB_HOST` 等连接配置，使用 `TEST_DB_NAME` 指定的库，默认 `ym_story_test`。请先确认连接的是开发实例，使用可清空的专用库和独立的上传目录。不要在生产部署目录执行测试。

```bash
TEST_DB_NAME=ym_story_test DEFAULT_IMPORT_PASSWORD=123456 npm --prefix app/backend test
(cd app/frontend && node --test tests/*.test.js)
npm --prefix app/frontend run build
(cd app/Aiscore && .venv/bin/python -m unittest discover -s tests -v)
```

- [后端测试](backend/tests/)串行验证权限、导入、并发防重、试听、排名、导出、删除和 Worker 恢复与停机。导入用例断言默认密码，命令中只为本次测试指定该值。
- [前端导出测试](frontend/tests/schoolExport.test.js)验证按校分表、并列入选、空名单、表头和格式。构建输出到 `app/frontend/dist/`。
- 学生端浏览器测试使用 Playwright 和模拟麦克风。首次使用可在 `app/frontend/` 执行 `npx playwright install chromium`，再从仓库根目录运行 `npm --prefix app/frontend run test:student`。已有 Chrome 时可设置 `PLAYWRIGHT_CHANNEL=chrome`。脚本会先构建，再用模拟接口检查移动端录音、上传和作品名校验。
- [Python 测试](Aiscore/tests/)默认跳过需要模型的用例。已准备权重时，用下面的命令验证真实预热以及整文件、分片评测的一致性。

```bash
(cd app/Aiscore && STORY_INTEGRATION=1 .venv/bin/python -m unittest discover -s tests -v)
```

修改导入表头时同步检查模板和别名映射。修改成绩列名时同步检查选手名单生成逻辑。修改评分规则时，除模型测试外还应核对后端字段映射、学生失败提示和[示例演练](#示例演练)。

## 生产部署

部署脚本面向 Linux 服务器。按仓库中的 Nginx 配置，`https://runzhixin.xyz` 的页面和 `/api` 请求会转发到 `127.0.0.1:8088`。Express 托管 `backend/public/` 和前端路由。PM2 管理 `ymstory-backend`、`ymstory-worker`，systemd 独立管理 `ymstory-soe.service`。

### 发布前准备

1. 本地准备 Bash、Node.js、npm、zip、SSH、SCP 和 sshpass。服务器需有 Node.js、npm、MySQL 8、unzip、curl、Python 与 venv、FFmpeg 和 ffprobe。评分服务安装脚本要求远端为 root，系统支持 systemd 以及 cgroup v2 的 CPU、内存和 Swap 限制。
2. 从两个模板创建本地配置，填写真实值。脚本会用 Bash 加载配置，请正确引用包含特殊字符的值。不要提交密钥、师生密码表、录音或转写。
3. 发布前备份数据库和服务器的 `backend/uploads/`。发布脚本保留远端上传目录，会重新同步其余后端文件，并执行数据库初始化。请把本地 `app/backend/public/` 留给打包脚本使用，脚本会清空它。

```bash
(
  cd app/deploy || exit 1
  test -f .env || cp .env.example .env
  test -f backend.env || cp backend.env.example backend.env
  chmod 600 .env backend.env
)
```

| 配置 | 内容与去向 |
| --- | --- |
| [deploy/.env.example](deploy/.env.example) → `deploy/.env` | 仅本机使用。填写 `SERVER_IP`、`SERVER_PORT`、`SERVER_USER`、`SERVER_PASS`、`SERVER_PATH`，核对 `DEPLOY_PORT` 和 `SOE_PORT` |
| [deploy/backend.env.example](deploy/backend.env.example) → `deploy/backend.env` | 上传为远端 `backend/.env`，权限 `600`。设置 `NODE_ENV=production`、数据库、随机 JWT 密钥、初始化密码和评分参数。不要混入 SSH 配置 |

`PORT` 必须与 `DEPLOY_PORT` 一致（默认 `8088`）。`SOE_API_URL` 必须匹配 `http://127.0.0.1:<SOE_PORT>`（默认 `8765`）。部署脚本要求 JWT 密钥至少 16 个字符且不能使用模板占位值。Express 监听 `0.0.0.0`，使用反向代理时应限制后端端口的外部访问。

### 选择发布方式

| 在仓库根目录执行 | 行为 |
| --- | --- |
| `bash app/deploy/deploy.sh` | 常规发布。首次缺少评分服务脚本或 systemd 服务未启用时，同时安装 Aiscore。已有服务会先检查就绪状态 |
| `bash app/deploy/deploy.sh --with-soe` | 同时更新 Python 代码和依赖，检查模型文件，重启评分服务并预热。修改评测逻辑时使用 |
| `bash app/deploy/deploy-soe.sh` | 单独部署评分服务，适用于只维护推理环境的场景 |

[主脚本](deploy/deploy.sh) 在本地构建前端并打包后端，在服务器暂存区安装依赖、初始化数据库，同步代码后重载 [PM2 进程](deploy/ecosystem.config.js)。API、评分服务和两个 PM2 进程检查通过后执行 `pm2 save`。

[推理服务脚本](deploy/soe-service.sh) 限制 CPU 为一核、内存回收阈值为 2368 MiB、内存上限为 2432 MiB、Swap 上限为 256 MiB。检查时同时核对实际限额和 `/readyz` 返回的进程 PID。更换模型权重前应先停止推理服务，避免覆盖正在映射的文件。

新主机还需单独配置 Nginx、证书及 PM2 开机启动。现有 [Nginx 配置](deploy/nginx-runzhixin.conf) 包含站点专用规则，上传请求体限制为 `32m`，迁移时请核对域名、证书与代理目标。使用 `pm2-root.service` 时，参照 [systemd 覆盖配置](deploy/pm2-root-ymstory.conf) 设置 MySQL 启停顺序和 240 秒停机时限，安装后执行 `systemctl daemon-reload`。PM2 给 Worker 的退出等待时间为 190 秒。

## 常见问题

| 现象 | 排查动作 |
| --- | --- |
| 登录页能打开，登录请求失败 | 分别检查直连 `3101/api/health` 和经 Vite 的 `5173/api/health`。仅后者失败时核对代理和实际 API 端口。`429` 表示登录暂时锁定 |
| 麦克风不可用 | 使用 HTTPS 或本机地址访问，确认系统和浏览器已授权。也可切换到文件上传 |
| 作品一直排队 | 检查 Worker 日志、数据库连接和 `/readyz`。未开启 `STORY_WARMUP=1` 时，按需加载模式的 `/readyz` 会持续返回 `503` |
| 上传成功但评分失败 | 查看失败提示并回听。服务中断时先修复服务，再重评原录音。内容不合格时需允许重传 |
| 试听中断 | 票据过期时重新打开试听窗口。`403` 检查账号与班级绑定，`404` 核对提交记录和 `stored_path` 所指文件 |
| 线上出现 `502` | 先直连 `8088/api/health`，检查 PM2 中 API 与 Worker 是否都在线，再核对 Nginx 的代理目标。`/api/health` 只验证 API 和 MySQL |

以下检查在**服务器部署根目录**执行，端口按默认配置填写。

```bash
curl -fsS http://127.0.0.1:8088/api/health
pm2 status
tail -n 60 logs/worker-out.log logs/worker-err.log
bash soe-service.sh check 8765
journalctl -u ymstory-soe -n 60 --no-pager
cat /sys/fs/cgroup/system.slice/ymstory-soe.service/memory.events
```

## 相关资料

- [HTTPS 入口与回滚说明](deploy/HTTPS.md) · [评分服务内存排查](../docs/incidents/2026-12-24-aliyun-crash-investigation.md) · [502 与进程恢复记录](../docs/incidents/2026-12-26-runzhixin-502.md)
- [管理员界面发布记录](../docs/releases/2026-12-26-admin-ui.md) · [初版系统设计](../docs/superpowers/specs/2026-12-21-story-audio-scoring-design.md) · [初版实现计划](../docs/superpowers/plans/2026-12-21-story-audio-scoring.md)

设计与发布记录反映当时的范围。现场录音、班主任允许重传、校内排名和多校选手名单等功能以当前实现为准。
