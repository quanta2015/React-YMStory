# 故事音频评分程序 — 系统设计文档

> **日期**：2026-12-21  
> **目标路径**：`/Users/quanta/Downloads/demo/YMStory/app/`（`backend/` 与 `frontend/`）  
> **参考项目**：`/Users/quanta/Downloads/demo/heart`（数据结构与前后端架构）、`/Users/quanta/Downloads/demo/YMStory/story-soe`（本机 Python AI 语音评测服务）

---

## 1. 项目意图与背景

学校组织一次学生故事朗读比赛活动。过去靠人工逐份听录音打分、手工汇总班级排名耗时费力；本系统将“名单导入 → 学生自助上传音频 → 后台 AI 自动评分 → 学生即时看分与排名 → 班主任导出本班排名公布 → 管理员全校筛选统计与导出”串成完整闭环。

系统面向三类角色：
1. **系统管理员（`admin`）**：通过 Excel 批量导入学生与教师数据并自动建立学校/班级/教师/学生关联；查看、筛选、导出全校成绩；处理异常评分（重试/重置）。
2. **班主任（`teacher`）**：登录后仅查看和导出本班学生成绩及全班排名，用于向班级公布结果。
3. **学生（`student`）**：使用用户名和密码登录后，在极简页面上传一次自己的故事音频；系统后台自动评分，评完后页面展示该生个人成绩和当前班级排名。

---

## 2. 目标、非目标与反目标

### 2.1 目标（Goals）
- 完整的三角色 RBAC 权限隔离与班级数据边界控制。
- 兼容 `heart` 项目风格的数据模型与 Excel 导入流程，自动建立班级、班主任与学生关联。
- 学生端极简体验：登录后直接上传音频，每人严格限交一次，上传后显示“系统正在评分”，完成后自动展示个人成绩与班级排名。
- 后台数据库轮询守护进程：独立后台 Worker 持续轮询数据库待评记录，解耦上传与本机单线程 `story-soe` 推理，服务重启不丢任务；支持管理员手动对单个或多个学生批量重新评分。
- 班主任端严格限权：只看、只导本班成绩与排名（含未提交名单）。
- 管理员端完整检索与导出：支持按班级、学生、教师、提交时间范围、分数范围组合筛选，并导出 Excel。

### 2.2 非目标（Non-Goals）
- 不做浏览器内在线录音（学生上传已录好的音频文件）。
- 不做多届/多场次比赛管理（本次按单场活动设计，预留字段易于日后扩展）。
- 不做有稿对照朗读（`RefText`）功能，统一使用 `story-soe` 无稿自由说模式。
- 不引入 `heart` 中的家长、教育局角色、心理量表或云端 OSS / 腾讯云密钥依赖。

### 2.3 反目标（Anti-Goals — 绝对不能发生）
- **越权访问**：班主任看到或导出非本班学生数据/音频；学生看到其他人的成绩、排名名单或音频。
- **重复刷分**：同一学生通过连点、多标签页或重放请求提交多份音频覆盖成绩。
- **阻塞与雪崩**：上传接口同步等待 FunASR 推理导致 HTTP 超时，或并发请求打爆单工作线程的 `story-soe`。
- **凭证泄露**：明文存密码，或在任何接口响应/日志中返回密码哈希。

---

## 3. 已确定的技术约束与架构

以下架构与业务规则已由需求方确认：

- **前端（`app/frontend`）**：React 18 + Vite 5 + Ant Design 5 + React Router + Axios（沿用 `heart`）。
- **后端（`app/backend`）**：Node.js (>=18) + Express 5 + MySQL 8（`mysql2/promise`）+ `multer`（文件上传）+ `xlsx`（Excel 读写）+ `jsonwebtoken`（JWT 鉴权）（沿用 `heart`）。
- **AI 评分引擎**：调用本机已部署的 `story-soe` FastAPI 服务（默认 `http://127.0.0.1:8765`，通过环境变量 `SOE_API_URL` 可配置）：
  - 接口：`POST /v1/evaluate?view=story`（multipart 字段 `file`，`RefText=""`，`ScoreCoeff=2.0`，`SessionId=sub_<submission_id>`）。
  - 音频约束：仅接受 `.mp3`、`.wav`、`.m4a`，单文件不超过 `30,000,000` 字节（30 MB）。
  - 推理特征：`story-soe` 为单进程单线程串行推理，后端必须通过单并发队列顺序调用。
- **提交次数**：学生每人严格只能递交一次。
- **学生端界面**：极简上传界面，无多余导航或功能；上传后显示“系统正在评分”；评分完成后展示个人成绩与当前班级排名。

---

## 4. 数据模型设计（MySQL 8）

数据结构参照 `/Users/quanta/Downloads/demo/heart/sql/heart.sql` 中的 `psych_users` 体系，并补充清晰的班级关联表与音频评分表。字符集统一 `utf8mb4` / `utf8mb4_0900_ai_ci`。

### 4.1 学校表 `story_schools` 与用户表 `story_users`
为兼顾单校开箱即用与多校不冲突，新增轻量学校表 `story_schools`：
```sql
CREATE TABLE story_schools (
  id INT NOT NULL AUTO_INCREMENT,
  name VARCHAR(64) NOT NULL COMMENT '学校名称（唯一）',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_school_name (name)
);
-- 初始化默认学校：id = 1, name = '默认学校'
```
- 导入时若 Excel 未填“学校名称”，默认归入 `id = 1`（`默认学校`）；若填写了具体学校名，按 `name` 自动查找或创建对应的 `story_schools` 记录并分配独立 `school_id`，避免不同学校的 `3-1` 班级发生碰撞。

```sql
CREATE TABLE story_users (
  id BIGINT NOT NULL AUTO_INCREMENT,
  school_id INT NOT NULL DEFAULT 1 COMMENT '关联 story_schools.id',
  school_name VARCHAR(64) NOT NULL DEFAULT '默认学校' COMMENT '学校名称冗余',
  real_name VARCHAR(64) NOT NULL COMMENT '姓名',
  username VARCHAR(64) NOT NULL COMMENT '登录用户名（学号/工号/账号，全局唯一）',
  password_hash VARCHAR(255) NOT NULL COMMENT '加盐哈希密码',
  sex VARCHAR(10) DEFAULT NULL COMMENT '性别',
  role ENUM('admin', 'teacher', 'student') NOT NULL COMMENT '角色',
  grade INT DEFAULT NULL COMMENT '年级（学生必填，如 1~12）',
  class_no INT DEFAULT NULL COMMENT '班级序号（学生必填，如 1~99）',
  classes JSON DEFAULT NULL COMMENT '班主任所带班级key数组，如 ["3-1"]（沿用 heart 约定）',
  status TINYINT NOT NULL DEFAULT 0 COMMENT '0正常 1禁用',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_username (username),
  KEY idx_school_role (school_id, role),
  KEY idx_school_grade_class (school_id, grade, class_no)
);
```

### 4.2 班级表 `story_classes` 与班主任关联表 `story_teacher_classes`
为了同时保持与 `heart` 中 `grade`/`class_no`/`classes` JSON 的一致性，并支持管理员按教师高效 SQL 筛选与班级展示：
```sql
CREATE TABLE story_classes (
  id BIGINT NOT NULL AUTO_INCREMENT,
  school_id INT NOT NULL DEFAULT 1,
  school_name VARCHAR(64) NOT NULL DEFAULT '默认学校',
  grade INT NOT NULL COMMENT '年级数字',
  class_no INT NOT NULL COMMENT '班级数字',
  class_key VARCHAR(32) NOT NULL COMMENT '标准key，如 3-1',
  class_name VARCHAR(64) NOT NULL COMMENT '中文显示名，如 三年级一班',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_school_grade_class (school_id, grade, class_no),
  KEY idx_class_key (class_key)
);

CREATE TABLE story_teacher_classes (
  id BIGINT NOT NULL AUTO_INCREMENT,
  teacher_id BIGINT NOT NULL COMMENT '关联 story_users.id (role=teacher)',
  class_id BIGINT NOT NULL COMMENT '关联 story_classes.id',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_teacher_class (teacher_id, class_id),
  KEY idx_class_id (class_id),
  CONSTRAINT fk_tc_teacher FOREIGN KEY (teacher_id) REFERENCES story_users(id) ON DELETE CASCADE,
  CONSTRAINT fk_tc_class FOREIGN KEY (class_id) REFERENCES story_classes(id) ON DELETE CASCADE
);
```
- **关联建立规则**：
  - 导入学生时，根据 `(school_id, grade, class_no)` 自动 `INSERT IGNORE` 到 `story_classes`。
  - 导入班主任时，解析其“管理班级”（支持 `3-1`、`三年级一班`、`3年级1班`，多班用逗号/顿号/分号分隔），同步写入 `story_users.classes` JSON，并自动创建对应 `story_classes` 记录及 `story_teacher_classes` 关联。
  - **重复导入同一账号（Upsert 规则）**：
    - **角色冲突校验**：若 Excel 中的 `username` 已存在但 `role` 不同（例如拿学生账号导入为教师），该行校验失败并报错跳过，绝不覆盖原角色。
    - **教师班级覆盖**：重复导入同一教师时，以本次 Excel 的“管理班级”为准**全量替换**其 `story_teacher_classes` 绑定与 `story_users.classes`，避免残留已卸任班级的越权访问。
    - **学生调班同步**：`story_users.(school_id, grade, class_no)` 为学生所属班级的唯一真相源；若已提交音频的学生经重导调整了班级，在同一事务内同步更新 `story_submissions.(school_id, grade, class_no)`，确保名单、排名与班主任试听权限口径一致。
    - **密码保留**：若账号已存在且 Excel 中密码为空，保留原密码不变；新账号密码为空时按默认策略生成初始密码（见第 6 节）。

### 4.3 故事音频提交与评分表 `story_submissions`
```sql
CREATE TABLE story_submissions (
  id BIGINT NOT NULL AUTO_INCREMENT,
  student_id BIGINT NOT NULL COMMENT '关联 story_users.id (role=student)',
  school_id INT NOT NULL DEFAULT 1,
  grade INT NOT NULL,
  class_no INT NOT NULL,
  original_filename VARCHAR(255) NOT NULL COMMENT '学生上传的原始文件名',
  stored_path VARCHAR(512) NOT NULL COMMENT '本地磁盘相对存储路径',
  mime_type VARCHAR(100) DEFAULT NULL,
  file_size INT NOT NULL COMMENT '字节数',
  status ENUM('pending', 'scoring', 'completed', 'failed') NOT NULL DEFAULT 'pending',
  total_score DECIMAL(6,2) DEFAULT NULL COMMENT 'Work.score 总分',
  fyjzd DECIMAL(6,2) DEFAULT NULL COMMENT 'Work.fyjzd 发音准确度加权分',
  fylld DECIMAL(6,2) DEFAULT NULL COMMENT 'Work.fylld 发音流利度加权分',
  yydc DECIMAL(6,2) DEFAULT NULL COMMENT 'Work.yydc 综合建议加权分',
  pron_accuracy DECIMAL(6,2) DEFAULT NULL COMMENT 'Response.PronAccuracy (0-100)',
  pron_fluency DECIMAL(6,4) DEFAULT NULL COMMENT 'Response.PronFluency (0-1)',
  suggested_score DECIMAL(6,2) DEFAULT NULL COMMENT 'Response.SuggestedScore (0-100)',
  transcript MEDIUMTEXT DEFAULT NULL COMMENT 'Analysis.Transcript 识别文本',
  analysis_json JSON DEFAULT NULL COMMENT 'Analysis 完整分析（长停顿、音高跨度等）',
  raw_response_json JSON DEFAULT NULL COMMENT 'story-soe 原始返回',
  error_message VARCHAR(500) DEFAULT NULL COMMENT '评分失败原因',
  submitted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  scored_at TIMESTAMP NULL DEFAULT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_student_once (student_id) COMMENT '数据库层强制每人仅可递交一次',
  KEY idx_school_grade_class_status (school_id, grade, class_no, status),
  KEY idx_submitted_at (submitted_at),
  KEY idx_total_score (total_score),
  CONSTRAINT fk_sub_student FOREIGN KEY (student_id) REFERENCES story_users(id) ON DELETE CASCADE
);
```

---

## 5. 核心业务流程与权限设计

### 5.1 身份认证与权限控制
- **登录接口**：`POST /api/auth/login`（输入 `username`、`password`）。
  - 沿用 `heart` 安全实践：统一返回模糊错误“用户名或密码错误”防止账号枚举；单账号连续失败 5 次锁定 1 分钟；响应中绝不返回 `password_hash`。
  - 签发 JWT（有效期默认 12 小时），Payload 含 `{ id, username, real_name, role, school_id }`。
- **权限中间件**：
  - `requireAuth`：校验 Bearer JWT，并从数据库确认用户仍存在且 `status = 0`。
  - `requireRole(...roles)`：严格按角色放行。
  - **班主任数据隔离**：所有班主任接口均从数据库实时查询当前登录 `teacher_id` 在 `story_teacher_classes` 中绑定的 `class_id` 集合，**绝不信任前端传入的班级 ID 作为权限依据**；若前端传了班级筛选参数，必须做交集校验，越权直接返回 `403`。
  - **音频试听权限**（`GET /api/audio/:submissionId`）：仅允许 `admin` 或该提交所属班级对应的 `teacher` 访问（支持 HTTP `Range` 请求以便浏览器拖动进度条）；学生访问直接返回 `403`。

### 5.2 管理员 Excel 导入（学生与教师）
- 提供**学生名单导入**与**教师（班主任）名单导入**两类入口，均支持下载标准 `.xlsx` 模板。
- **表头别名自动识别**（沿用 `heart`）：
  - **学生表**：`姓名`（real_name）、`用户名`/`学号`/`账号`（username）、`密码`（password，可选）、`年级`（grade，支持 `3` 或 `三年级`）、`班级`（class_no，支持 `1` 或 `一班` 或 `1班`）、`性别`（sex，可选）、`学校`/`学校名称`（school_name，可选，默认“默认学校”）。
  - **教师表**：`姓名`（real_name）、`用户名`/`工号`/`账号`（username）、`密码`（password，可选）、`管理班级`/`班级`/`所带班级`（classes，支持 `3-1`、`三年级一班`、多个班级用 `,` / `，` / `、` / `;` 分隔；也兼容分开的 `年级` + `班级` 两列）、`性别`（sex，可选）、`学校`/`学校名称`（school_name，可选）。
- **导入反馈**：返回成功新增数、更新数、失败行号及具体原因；若存在自动生成的初始密码，前端支持一键导出“本次导入账号密码表（Excel）”供学校分发。

### 5.3 学生上传与评分状态流转
1. 学生登录后，前端调用 `GET /api/student/submission` 获取当前状态：
   - **未提交（`not_submitted`）**：显示极简音频上传区（点击或拖拽选择 MP3/WAV/M4A，校验 <= 30 MB）与“提交作品”按钮。
   - **排队中 / 评分中（`pending` / `scoring`）**：显示“文件上传完成，系统正在评分，请稍候…”，前端每 3 秒自动轮询 `GET /api/student/submission`。
   - **评分完成（`completed`）**：停止轮询，展示该生的总分、各分项得分（发音准确度、流利度、综合表达）及**当前班级排名**（如“班级第 3 名 / 已评 28 人”）。
   - **评分失败（`failed`）**：停止轮询，展示温和提示（“系统评分遇到异常，请联系班主任或管理员处理”），不暴露底层堆栈。
2. **严格限交一次**：
   - `POST /api/student/submission` 先查是否已有记录，再靠 `story_submissions.uk_student_once` 兜底；若已存在记录则返回 `409 Conflict`（“您已提交过作品，每人仅限提交一次”），并立即清理本次临时文件。
   - 上传文件保存到 `app/backend/uploads/<school_id>/<grade>-<class_no>/<student_id>_<timestamp>.<ext>`（拒绝路径穿越，只保留白名单后缀 `.mp3`/`.wav`/`.m4a`）。

### 5.4 后台评分守护进程（数据库轮询 Worker）
- 采用**独立后台守护进程**（如 `app/backend/worker.js`，可通过独立命令启动，也可由主服务拉起/守护管理），按固定间隔（默认每 2 秒）查询 MySQL `story_submissions` 表中 `status = 'pending'` 的记录，按 `submitted_at ASC, id ASC` 逐条串行处理（并发度严格为 1，匹配 `story-soe` 的单工作线程推理）。
- **处理流程**：
  1. **原子抢占**：`UPDATE story_submissions SET status = 'scoring', error_message = NULL WHERE id = ? AND status = 'pending'`，确认 `affectedRows === 1` 后开始评测，避免重复消费。
  2. **调用 `story-soe`**：读取 `stored_path` 对应音频文件，以 `multipart/form-data` 调用 `POST ${SOE_API_URL}/v1/evaluate?view=story`（`RefText=""`，`ScoreCoeff=2.0`，`SessionId=sub_${id}`，超时 180 秒）。
  3. **写回结果**：成功后解析 `Work.score`、`Work.fyjzd`、`Work.fylld`、`Work.yydc`、`Response.PronAccuracy`、`Response.PronFluency`、`Response.SuggestedScore`、`Analysis.Transcript` 及完整 JSON，写入数据库并将状态更新为 `completed`、记录 `scored_at`。
  4. **失败落库**：若 `story-soe` 返回 415/422（音频损坏或无有效中文语音）或超时/500，将状态更新为 `failed` 并写入人类可读的 `error_message`。
- **异常自愈**：守护进程启动时，将因意外崩溃遗留的 `status = 'scoring'` 记录重置回 `pending`，确保不会永久卡死。
- **管理员手动批量重新评分**：管理员可在后台勾选单个或多个已提交学生（支持对 `completed` 与 `failed` 状态的记录触发；若记录正在 `scoring` 中则跳过并提示），点击“重新评分”（`POST /api/admin/submissions/rescore`，传入 `submission_ids` 数组），后端将这些记录状态重置为 `pending`、清空 `error_message` 与 `scored_at`，由守护进程自动按序重新评分并覆盖更新分数与分析结果。在重评完成前，该生状态显示为“评分中”并暂不计入有效排名，待重评完成自动恢复排名。

### 5.5 排名算法（标准竞赛排名 1-2-2-4）
- 沿用 `heart/backend/utils/rankingUtil.js` 规则：
  - 仅对**同一班级内 `status = 'completed'`** 的学生按 `total_score DESC` 排名；总分完全相同者并列同一名次，下一名次跳过对应人数（如 92、90、90、88 对应第 1、2、2、4 名）。
  - 未提交、评分中、评分失败的学生排名记为 `null`（界面与导出 Excel 显示为 `-` 或对应状态文字，不占用有效名次）。
  - 学生端看到的“当前班级排名”与班主任端看到的“全班排名”共用同一套后端排名计算函数，保证口径完全一致。

### 5.6 班主任端与管理员端功能
- **班主任端**：
  - 若班主任带多个班，顶部提供班级切换下拉框（仅限自己所带班级）；单班默认直接展示本班。
  - 顶部汇总卡片：本班总人数、已提交/已评分人数、未提交人数、班级平均分、最高分。
  - 成绩与排名表：全班学生列表（含未提交），展示班级排名、姓名、用户名、提交状态、总分、准确度、流利度、综合分、提交时间，支持在线试听原音频、查看 AI 识别文本。
  - 一键导出本班成绩与排名 Excel（`.xlsx`）。
- **管理员端**：
  - **成绩管理页**：展示全校学生成绩，支持组合筛选：
    - 班级（年级 / 班级下拉）
    - 学生（姓名或用户名模糊搜索）
    - 班主任（按教师筛选，自动过滤该教师所带班级的学生）
    - 提交状态（全部 / 已评分 / 评分中 / 评分失败 / 未提交）
    - 提交时间范围（起止日期时间）
    - 分数范围（最低分 ~ 最高分）
  - 成绩列表支持分页、按总分/提交时间排序、在线试听原音频、查看识别文本。
  - **重新评分与异常处置**：支持勾选单个或多个已提交学生（`completed` / `failed`），手动触发“批量重新评分”；对明确损坏或错传的录音支持管理员“重置提交资格”（`DELETE /api/admin/submissions/:id`，需二次确认，删除该提交记录与本地音频文件，允许该学生重新上传一次）。
  - **账号与密码管理**：支持管理员/班主任登录后自行修改密码（学生端不弹强制改密，保持登录后直接上传的极简体验）；管理员可在人员列表对单个账号重置密码或启用/禁用（被禁用 `status = 1` 的学生不计入班级人数、排名与导出）。
  - **成绩导出**：按当前筛选条件导出 Excel（`.xlsx`），包含学校、年级、班级、班主任、姓名、用户名、状态、总分、各分项分、班级排名、提交时间、评分时间。
  - **人员与班级导入页**：学生/教师 Excel 上传、模板下载、导入结果明细、班级-教师-学生关联一览表。

---

## 6. 本次设计中的默认决策（供审阅确认）

以下细节已按常见工程与业务实践直接定案，如有需要调整的地方请直接指出：
1. **密码哈希与初始密码**：使用 Node.js 内置 `crypto.scrypt` 加随机盐存储密码（无需原生编译依赖）；Excel 导入新账号时若未填密码，默认使用 `123456`（也可在 Excel 中显式指定）；初始化脚本自动创建一个默认管理员账号（`admin` / `Admin@123456`），管理员与班主任支持在后台自助修改密码，学生端不做强制改密弹窗。
2. **音频存储位置**：直接存于本机 `app/backend/uploads/` 目录并通过受鉴权接口流式分发（不暴露静态目录直接访问，防止越权下载）。
3. **单校/多校兼容**：新增轻量 `story_schools` 表；Excel 中“学校名称”列可选，留空默认归入 `id = 1`（`默认学校`），填写不同学校名则自动分配独立 `school_id`，防止多校同班号冲突。
4. **重复导入与状态口径**：同用户名跨角色导入直接报错拦截；重导教师时以最新 Excel 的“管理班级”全量替换原班级绑定；学生调班时同步更新其提交记录的班级字段；被禁用（`status = 1`）的学生不计入班级总人数、排名与成绩导出。
5. **重评与重置状态范围**：管理员的“批量重新评分”和“重置提交资格”均支持对 `completed` 和 `failed` 状态记录操作（`scoring` 进行中跳过防并发冲突）；重评期间暂显示“评分中”，完成后覆盖分数并恢复排名。
6. **中文年级/班级解析**：导入时自动兼容数字与中文写法（如 `三年级` → `3`，`二班` / `2班` → `2`，`3-2` → `grade=3, class_no=2`）。

---

## 7. 留给实现阶段（Builder）决定的部分

- 具体的 Ant Design 页面视觉布局、表格列宽、默认分页大小与空状态文案。
- 后端路由文件、Service、Repository/DAO 的具体模块拆分方式。
- 数据库初始化脚本（`sql/schema.sql` + `scripts/init-db.js`）与 `.env.example` 配置项命名。
- 自动化测试（权限隔离测试、Excel 导入解析测试、单次提交并发防重测试、排名算法测试、评分队列模拟测试）的组织方式。
