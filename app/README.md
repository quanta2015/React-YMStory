# 云美故事 · 杭州市余杭区云会小学故事音频评分系统

![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18.0-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/Frontend-React%2018%20%2B%20Vite%205-1D4670?logo=react&logoColor=white)
![Ant Design](https://img.shields.io/badge/UI-Ant%20Design%205.27-1D4670?logo=antdesign&logoColor=white)
![Express](https://img.shields.io/badge/Backend-Express%205.1-000000?logo=express&logoColor=white)
![MySQL](https://img.shields.io/badge/Database-MySQL%208.0-4479A1?logo=mysql&logoColor=white)
![Python](https://img.shields.io/badge/AI%20Engine-Python%203.11%2B%20%2F%20FunASR-3776AB?logo=python&logoColor=white)
![Tests](https://img.shields.io/badge/Backend%20Tests-27%20Passed-2A6F5E)

面向**杭州市余杭区云会小学（浙江省少儿故事讲演基地）**故事朗读比赛场景打造的智能化故事音频评分与排名平台，服务**系统管理员、班主任、学生**三类角色，贯通「Excel 名单导入 → 学生自助上传音频（每人限交一次）→ 后台守护进程串行调用本地 AI 评分 → 学生即时查看成绩与班级排名 → 班主任导出本班排名公布 → 管理员全校多维筛选、批量重评与导出」的完整业务闭环。

---

## 目录

- [技术栈](#技术栈)
- [系统架构与评分链路](#系统架构与评分链路)
- [核心功能特性](#核心功能特性)
- [数据库模型概览](#数据库模型概览)
- [核心 API 接口](#核心-api-接口)
- [项目目录结构](#项目目录结构)
- [本地开发快速启动](#本地开发快速启动)
- [生产部署指南（HTTPS + 8088 后端）](#生产部署指南https--8088-后端)
- [自动化测试与验证](#自动化测试与验证)
- [编码与安全规范](#编码与安全规范)
- [相关文档](#相关文档)

---

## 技术栈

| 层级 | 核心技术与版本 | 说明 |
| --- | --- | --- |
| **前端** | React `18.3` + Vite `5.4` + Ant Design `5.27` + React Router `7.9` + Axios `1.12` | 深蓝书院视觉主题、Story SVG 品牌插画、桌面单屏自适应分页、全站移动端响应式 |
| **后端 API** | Node.js `>= 18` + Express `5.1` + `mysql2` `3.15` + `multer` `2.0` + `xlsx` `0.18` + `jsonwebtoken` `9.0` | RBAC 权限网关、Excel 读写、单次提交原子约束、HTTP Range 音频流与生产静态托管 |
| **后台评分守护进程** | Node.js 独立常驻进程（`backend/worker.js`） | 数据库轮询串行消费待评任务、崩溃重启自动恢复、支持管理员批量重评 |
| **AI 语音评测引擎** | Python `3.11/3.12` + FastAPI + Uvicorn + FunASR `1.2.7` + PyTorch `2.7` + FFmpeg | 本地离线推理（SeACo-Paraformer + FSMN-VAD），无需云端语音密钥，监听 `127.0.0.1:8765` |
| **数据库** | MySQL `8.0`（`utf8mb4_0900_ai_ci`） | 兼容多校/多班、师生关联、唯一提交约束与完整评分/转写存储 |
| **进程与部署** | PM2 + systemd + Bash 一键部署（`deploy.sh` / `deploy-soe.sh`） | 单端口（`8088`）托管前后端，同时守护 API、Worker、Python 推理三进程 |

---

## 系统架构与评分链路

```mermaid
flowchart LR
    Browser["学生 / 班主任 / 管理员<br/>(PC & 手机浏览器)"] -->|HTTPS :443| Nginx["Nginx<br/>runzhixin.xyz"]
    Nginx -->|HTTP 127.0.0.1:8088| API["ymstory-backend<br/>(Express 5 + 静态 SPA)"]
    API -->|读写用户/班级/提交记录| MySQL[("MySQL 8.0<br/>ym_story")]
    API -->|音频落盘| Disk[("本地磁盘<br/>backend/uploads/")]
    Worker["ymstory-worker<br/>(独立 DB 轮询守护进程)"] -->|每 2s 原子抢占 pending| MySQL
    Worker -->|读取音频| Disk
    Worker -->|POST /v1/evaluate?view=story<br/>127.0.0.1:8765| SOE["ymstory-soe<br/>(Python FastAPI + FunASR + FFmpeg)"]
    SOE -->|返回总分/分项/转写 JSON| Worker
    Worker -->|回写分数与 completed 状态| MySQL
```

### 音频异步评分闭环
1. **上传落盘**：学生上传 `.mp3` / `.wav` / `.m4a`（上限 `30 MB`），经 `multer` 后缀与体积校验后落盘至 `backend/uploads/<school_id>/<grade>-<class_no>/`，写入 `story_submissions`（`status = 'pending'`，`UNIQUE KEY uk_student_once(student_id)` 防止重复提交）。
2. **原子抢占**：独立守护进程 `worker.js` 按 `submitted_at ASC, id ASC` 串行轮询，执行 `UPDATE story_submissions SET status = 'scoring' WHERE id = ? AND status = 'pending'` 防止重复消费。
3. **离线 AI 评分**：`scoringClient.js` 以 `multipart/form-data` 调用本机 `http://127.0.0.1:8765/v1/evaluate?view=story`（无稿自由说模式，`ScoreCoeff = 2.0`，超时 180 秒）。
   无稿录音先检查内容有效性，要求至少识别出 30 个汉字、5 秒有效语音，排除高度重复的试音。未通过时返回 422，Worker 记录为 failed，不生成分数，不进入班级排名。学生端只显示已知的录音问题。提交后仍按单次提交规则处理，管理员可核实后重置资格。更新此规则需同步发布 Aiscore、后端和前端。旧成绩需由管理员选择对应记录重新评分。
4. **回写与展示**：评分完成后写入 `total_score`、`fyjzd`（发音准确度）、`fylld`（流利度）、`yydc`（综合表达）、`transcript`（AI 识别文本）及分析 JSON，状态置为 `completed`。学生页每 3 秒自动轮询并实时展示总分与当前班级排名。
5. **自愈与重评**：`worker.js` 启动时自动把意外中断残留的 `scoring` 记录重置回 `pending`；管理员在后台勾选任意学生触发“批量重新评分”时，清空旧分数并将状态重置为 `pending`，由守护进程自动重评覆盖。

---

## 核心功能特性

### 1. 学生端（`student`）
- **极简移动端友好体验**：用户名 + 密码登录后直接进入「云美少年讲演台」，无多余菜单干扰。
- **严格单次递交**：数据库唯一键 + 接口并发防护，支持拖拽或手机音频选择器上传，附带实时上传进度条。
- **即时状态反馈**：上传后展示跃动声波动效与“系统正在评分”，完成后自动展示个人总分、三维分项得分与当前班级排名（标准竞赛排名 `1-2-2-4`）。

### 2. 班主任端（`teacher`）
- **严格本班数据隔离**：服务端实时查询 `story_teacher_classes` 绑定关系，绝不信任前端传入的 `classId`，跨班访问成绩、导出或试听一律返回 `403`。
- **班级统计与排名**：顶部展示本班人数、已评/未提交数、平均分、最高分；全班名单含未提交学生，前三名以金/银/铜牌样式突出，支持多班班主任自由切换班级。
- **试听、核验与导出**：支持在线试听本班学生原音频（短时凭证 + HTTP `206 Range` 流式播放）、查看 AI 转写文本，一键导出本班成绩与排名 `.xlsx`。

### 3. 系统管理员端（`admin`）
- **Excel 师生导入与自动关联**：支持下载标准学生/教师模板、表头别名自动识别与中文年级/班级解析（如 `三年级`、`2班`、`3-1、三年级二班`）；支持多校隔离、跨角色冲突拦截、教师重导班级全量覆盖、学生调班自动同步提交记录，并可一键导出本次自动生成初始密码的账号表（`.xlsx`）。
- **全校多维筛选与导出**：支持按**班级、班主任、学生（姓名/用户名模糊）、状态、提交时间范围、分数范围**组合筛选，并导出筛选后的完整成绩 `.xlsx`（含真实班级排名）。
- **批量手动重评与资格重置**：支持勾选单个或多个已提交学生一键批量重新评分（自动跳过正在 `scoring` 中的记录）；支持对损坏/错传录音重置提交资格（二次确认后删除记录与音频文件）。
- **账号管理与单屏分页**：支持按角色/关键词检索账号、启用/禁用账号（禁用学生自动排除出班级总人数、排名与导出）与重置密码；桌面端采用 `100vh` 自适应按屏分页（无页面纵向滚动条），手机端自动切换为抽屉导航与自然滚动。

---

## 数据库模型概览

表结构定义见 [backend/sql/schema.sql](backend/sql/schema.sql)，初始化脚本见 [backend/scripts/init-db.js](backend/scripts/init-db.js)：

| 表名 | 职责与核心约束 |
| --- | --- |
| `story_schools` | 学校表（`uk_school_name`），默认初始化 `id = 1`（`默认学校`），多校导入互不碰撞 |
| `story_users` | 统一用户表（`admin` / `teacher` / `student`），`uk_username`、`password_hash`（`scrypt` 随机盐）、`grade`、`class_no`、`classes` JSON、`status`（0正常/1禁用） |
| `story_classes` | 班级表（`uk_school_grade_class`），规范化 `class_key`（如 `3-1`）与中文名（如 `三年级一班`） |
| `story_teacher_classes` | 班主任—班级多对多关联表（`uk_teacher_class`），作为班主任权限隔离与管理员按教师筛选的权威依据 |
| `story_submissions` | 音频提交与评分结果表（`uk_student_once(student_id)` 强制每人仅交一次），保存音频元信息、状态机（`pending`/`scoring`/`completed`/`failed`）、总分、分项分、转写文本及原始返回 JSON |

---

## 核心 API 接口

| 模块 | 方法与路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| 健康检查 | `GET /api/health` | 公开 | 探测后端与 MySQL 连通性 |
| 认证 | `POST /api/auth/login` | 公开 | 登录签发 JWT（防枚举、5 次错锁 1 分钟） |
| 认证 | `GET /api/auth/me` | 已登录 | 获取当前用户信息（实时校验禁用状态） |
| 认证 | `POST /api/auth/change-password` | `admin`/`teacher` | 修改本人登录密码 |
| 学生 | `GET /api/student/submission` | `student` | 查询个人提交状态、总分、分项分及班级排名 |
| 学生 | `POST /api/student/submission` | `student` | 上传故事音频（`multipart/form-data`，限一次） |
| 班主任 | `GET /api/teacher/classes` | `teacher` | 获取所带班级列表 |
| 班主任 | `GET /api/teacher/scores` | `teacher` | 获取本班学生成绩与排名（支持 `classId` 校验） |
| 班主任 | `GET /api/teacher/scores/export` | `teacher` | 导出本班成绩与排名 `.xlsx` |
| 音频流 | `POST /api/audio/:id/ticket` | `admin`/本班`teacher` | 签发 5 分钟单条音频短时播放凭证 |
| 音频流 | `GET /api/audio/:id?ticket=...` | 持有效凭证/Bearer | HTTP `206 Range` 流式播放原音频 |
| 管理员 | `GET /api/admin/templates/{students,teachers}` | `admin` | 下载学生 / 教师标准 Excel 导入模板 |
| 管理员 | `POST /api/admin/import/{students,teachers}` | `admin` | 导入学生 / 教师 Excel 并自动建立关联 |
| 管理员 | `POST /api/admin/import/export-credentials` | `admin` | 导出本次自动生成的账号密码 `.xlsx` |
| 管理员 | `GET /api/admin/scores` / `scores/export` | `admin` | 全校多维组合筛选成绩 / 导出筛选结果 `.xlsx` |
| 管理员 | `POST /api/admin/submissions/rescore` | `admin` | 勾选多个 `submission_ids` 批量手动重新评分 |
| 管理员 | `DELETE /api/admin/submissions/:id` | `admin` | 重置单生提交资格（删记录与音频） |
| 管理员 | `GET /api/admin/classes` / `teachers` / `users` | `admin` | 班级关联一览、教师列表、账号启禁用与重置密码 |

---

## 项目目录结构

```text
app/
├── README.md                          # 本说明文档
├── Aiscore/                           # Python 本地 AI 语音评测服务（FastAPI + FunASR）
│   ├── requirements.txt               # Python 依赖清单
│   ├── src/                           # 核心评测包（api.py, audio.py, recognition.py, scoring.py, models.py 等）
│   └── tests/                         # Python 单元测试
├── backend/                           # Node.js Express 5 后端与评分守护进程
│   ├── server.js                      # Express 应用装配、API 路由与生产 SPA 静态托管
│   ├── worker.js                      # 独立数据库轮询评分守护进程
│   ├── .env.example                   # 本地环境变量模板
│   ├── config/db.js                   # MySQL 连接池与事务封装
│   ├── sql/schema.sql                 # 5 张核心表 MySQL 8 DDL
│   ├── scripts/init-db.js             # 幂等建库、建表与默认管理员初始化脚本
│   ├── middleware/                    # JWT 鉴权、RBAC 角色守卫、登录防爆破限流
│   ├── routes/                        # auth / student / teacher / admin / audio 路由层
│   ├── services/                      # 业务逻辑、Excel 导入、评分客户端与 Worker 服务
│   ├── utils/                         # scrypt 密码、中文班级解析、1-2-2-4 排名、Excel 工具
│   └── tests/                         # 6 组后端集成与回归测试（27 项用例）
├── frontend/                          # React 18 + Vite 5 + Ant Design 5 前端
│   ├── index.html
│   ├── vite.config.js                 # 开发代理 /api -> http://127.0.0.1:3001
│   └── src/
│       ├── api/client.js              # Axios 实例、Bearer 注入、Blob 错误解码与下载工具
│       ├── context/AuthContext.jsx    # 登录态与角色跳转上下文
│       ├── hooks/useViewportPageSize.js # 桌面端按视口高度动态计算表格分页大小
│       ├── styles/yunhui.css          # 云会小学深蓝鎏金主题与移动端响应式样式
│       ├── components/                # YunhuiBrand（Story SVG 徽标/插画）、AudioPreviewModal、ChangePasswordModal
│       └── pages/                     # LoginPage、StudentPage、TeacherPage、AdminLayout/Scores/Import/Users
├── deploy/                            # 阿里云 8088 端口一键部署套件
│   ├── deploy.sh                      # 主部署脚本（编译前端 + 暂存区部署 + PM2 重载 + 双端口探活）
│   ├── deploy-soe.sh                  # Python Aiscore 部署脚本（自动优先安装 CPU 版 PyTorch + 拉取模型）
│   ├── ecosystem.config.js            # PM2 守护 API 与 Worker
│   ├── soe-service.sh                 # systemd 评分服务、资源限制与就绪检查
│   ├── .env.example                   # 本地 SSH 部署配置模板（永不上传）
│   └── backend.env.example            # 生产后端运行环境模板（上传后权限 600）
└── test-data/                         # 可直接导入测试的示例 Excel 名单
    ├── 测试学生名单.xlsx
    └── 测试教师名单.xlsx
```

---

## 本地开发快速启动

### 前置依赖
- Node.js `>= 18`（推荐 `20`）
- MySQL `8.0`
- Python `3.11` 或 `3.12` + `ffmpeg` / `ffprobe`

### 1. 启动本机 Python AI 语音评测服务（`Aiscore`）
```bash
cd app/Aiscore
python3.11 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m src.models
.venv/bin/python -m uvicorn src.api:app --host 127.0.0.1 --port 8765
```

### 2. 配置并初始化 MySQL 数据库
```bash
cd app/backend
cp .env.example .env   # 填写本地 DB_PASSWORD 与随机 JWT_SECRET
npm install
npm run init-db        # 自动创建 ym_story 库、5 张表及默认管理员 admin
```

### 3. 启动后端 API 与后台评分守护进程
终端 1（API 服务，默认 `http://127.0.0.1:3001`）：
```bash
cd app/backend
npm start
```
终端 2（数据库轮询评分守护进程）：
```bash
cd app/backend
npm run worker
```

### 4. 启动前端开发服务（默认 `http://127.0.0.1:5173`）
```bash
cd app/frontend
npm install
npm run dev
```

打开 `http://127.0.0.1:5173`，使用默认管理员登录，进入「人员与班级导入」上传 `app/test-data/测试学生名单.xlsx` 与 `app/test-data/测试教师名单.xlsx` 即可体验完整三角色流程。

---

## 生产部署指南（HTTPS + 8088 后端）

部署套件位于 `app/deploy/`，采用**前后端单端口融合托管**（`8088` 端口同时提供前端静态资源与 `/api/*`），PM2 守护 API 与 Worker。systemd 单独管理 `ymstory-soe.service`。部署需要 root、systemd、cgroup v2 及 CPU、内存和 Swap 控制器。

生产入口为 [https://runzhixin.xyz](https://runzhixin.xyz)，由 Nginx 转发到 `127.0.0.1:8088`；AIquestion 使用 [http://runzhixin.xyz:9001](http://runzhixin.xyz:9001)。当前 Nginx 配置、验证与回滚方法见 [deploy/HTTPS.md](deploy/HTTPS.md)。

### 1. 准备本地部署配置
```bash
cd app/deploy
cp .env.example .env                 # 填写 SERVER_IP、SERVER_USER、SERVER_PASS（永不上传）
cp backend.env.example backend.env   # 填写生产 DB_*、强随机 JWT_SECRET、DEFAULT_ADMIN_PASS
```
> `deploy.sh` 会自动拦截未替换的占位密钥、`DEPLOY_PORT` 与 `PORT` 不一致以及误将 `SERVER_PASS` 写入 `backend.env` 的配置错误。

### 2. 一键发布
```bash
# 常规发布（首次部署若服务器未安装 Aiscore 会自动一并安装并下载 FunASR 模型；后续日常发布约 10~40 秒）
./deploy.sh

# 强制同步更新 Python Aiscore 评测代码并重载 ymstory-soe
./deploy.sh --with-soe
```

### 3. 服务器运维注意事项
- **防火墙/安全组**：YMStory 通过 TCP `443` 提供 HTTPS，TCP `80` 用于 HTTPS 跳转及证书续期；AIquestion 使用 TCP `9001`。`8088` 是反向代理后端端口，`8765` 仅监听 `127.0.0.1`。
- **资源隔离**。在当前 2 核、3,499 MiB 主机上，评分进程与 FFmpeg 共用一个独立 cgroup。CPU 配额为一核，内存回收阈值为 2,368 MiB，硬上限为 2,432 MiB，Swap 上限为 256 MiB。服务启动前检查内核实际限额，缺少限制时启动失败。不要再用 PM2 启动第二份模型。
- **就绪检查**。常规发布复用已预热的模型。更新 Python 时执行 `./deploy.sh --with-soe`。生产环境用随附样例完成真实评分后才开放端口。发布脚本将 `/readyz` 中的 PID 与 systemd 主进程核对，并检查 Worker 和 API。生产 Worker 在领取待评任务前检查就绪状态。服务离线时任务继续排队，已开始的任务若在执行期间异常中断仍需检查失败记录。
- **运维命令**。在服务器部署根目录运行 `bash soe-service.sh check 8765` 检查就绪状态和限额。运行 `journalctl -u ymstory-soe -n 60` 查看日志。检查 `/sys/fs/cgroup/system.slice/ymstory-soe.service/memory.events` 中的 high、oom 和 oom_kill 计数。服务启动失败时先修复模型文件或限额，再执行 `./deploy.sh --with-soe`。连续失败会触发 systemd 启动频率限制。
- **数据保护**：重新部署时脚本通过暂存区验证无误后再切换，**自动保留线上 `backend/uploads/` 历史录音与数据库数据**。

---

## 自动化测试与验证

### 后端自动化测试（27 项用例）
```bash
cd app/backend
npm test
```
测试套件覆盖：
- `tests/utils.test.js`：密码随机盐哈希、中英文年级/班级解析、1-2-2-4 排名、Excel 读写与别名映射。
- `tests/auth.test.js`：登录、防枚举统一 401、5 次错锁 429、禁用账号即时吊销 Token、改密权限。
- `tests/import.test.js`：学生/教师导入、多校隔离防冲突、跨角色拦截、教师重导班级覆盖、学生调班同步提交记录。
- `tests/submission-worker.test.js`：单次提交并发防重（409 + 孤儿文件清理）、非法/空音频拦截、音频流 RBAC、Worker 原子抢占/失败落库/崩溃恢复、`story-soe` HTTP 客户端映射。
- `tests/access-and-query.test.js`：班主任跨班越权 403、禁用生排除、管理员多维筛选与导出、批量重评跳过 `scoring`、重置提交资格。
- `tests/review-fixes.test.js`：短时音频凭证 `206 Range` 流式播放、`/api` JSON 404、损坏 Excel 400、分页非数字参数容错、重评清空旧分。

### 前端构建验证
```bash
cd app/frontend
npm run build
```

### Python 评测引擎测试
```bash
cd app/Aiscore
.venv/bin/python -m unittest discover -s tests -v
```

---

## 编码与安全规范

- **零硬编码密钥**：`JWT_SECRET` 启动时强制校验（未配置或长度不足直接拒绝启动）；生产 `.env` 权限严格 `600`，`deploy/.env` 绝不上传至服务器。
- **密码安全**：统一使用 Node 内置 `crypto.scrypt` + 16 字节随机盐 + `crypto.timingSafeEqual`，任何接口响应与日志均不输出 `password_hash`。
- **数据边界**：班主任权限一律从服务端数据库实时解析 `story_teacher_classes`；学生音频绝不暴露为公开静态目录，仅允许管理员与本班班主任通过短时单条凭证访问。
- **前后端职责分离**：后端按 `routes -> services -> utils/config` 分层；前端桌面端与移动端样式通过 `.yh-viewport-*` 媒体查询解耦，不引入外网阻塞字体 CDN。

---

## 相关文档

- 系统设计文档：[docs/superpowers/specs/2026-12-21-story-audio-scoring-design.md](../docs/superpowers/specs/2026-12-21-story-audio-scoring-design.md)
- 实现计划文档：[docs/superpowers/plans/2026-12-21-story-audio-scoring.md](../docs/superpowers/plans/2026-12-21-story-audio-scoring.md)
- Python 语音评测模块说明：[Aiscore/README.md](Aiscore/README.md)
