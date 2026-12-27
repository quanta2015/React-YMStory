# 故事音频评分程序 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a three-role (`admin`, `teacher`, `student`) story audio scoring web application in `/Users/quanta/Downloads/demo/YMStory/app/` with Excel roster import, strictly single-submit student audio upload, a standalone DB-polling background daemon calling local `story-soe`, class-isolated teacher rankings/export, and full-school admin filtering/batch-rescoring/export.

**Architecture:** Aligns with `/Users/quanta/Downloads/demo/heart` using React 18 + Vite 5 + Ant Design 5 on the frontend and Node.js 20 + Express 5 + MySQL 8 (`mysql2/promise`) on the backend. Uploaded audio files are saved to local disk (`app/backend/uploads/`) and persisted as `pending` in `story_submissions`; an independent background daemon (`app/backend/worker.js`) polls MySQL serially (concurrency = 1) to call `http://127.0.0.1:8765/v1/evaluate?view=story` and write scores back to MySQL.

**Tech Stack:** Node.js 20, Express 5, MySQL 8 (`mysql2/promise`), `multer`, `xlsx`, `jsonwebtoken`, `node:test`, React 18, Vite 5, Ant Design 5, React Router 7, Axios.

**Spec:** `/Users/quanta/Downloads/demo/YMStory/docs/superpowers/specs/2026-12-21-story-audio-scoring-design.md`

## Global Constraints

- Workspace target: `/Users/quanta/Downloads/demo/YMStory/app/backend` and `/Users/quanta/Downloads/demo/YMStory/app/frontend`.
- Audio limits (matching `story-soe`): only `.mp3`, `.wav`, `.m4a`; max `30_000_000` bytes (30 MB).
- Scoring mode: `story-soe` free storytelling (`RefText=""`, `ScoreCoeff=2.0`, `POST ${SOE_API_URL}/v1/evaluate?view=story`), strictly serial (concurrency = 1).
- Submission limit: strictly one submission per student (`UNIQUE KEY uk_student_once (student_id)`).
- Password security: `crypto.scrypt` with per-user random salt; never store plaintext passwords or expose `password_hash` in responses/logs; login returns generic `"用户名或密码错误"` and locks per-username for 60s after 5 consecutive failures.
- Ranking rule: standard competition ranking (1, 2, 2, 4) among `status = 'completed'` and active (`story_users.status = 0`) students within the same `(school_id, grade, class_no)`.
- Audio access: never expose `uploads/` as static files; stream only via authenticated `GET /api/audio/:submissionId` (`admin` or assigned `teacher` only; `student` gets `403`).

## Review Focus

1. **Concurrent double-submit by the same student**: two simultaneous `POST /api/student/submission` requests must allow only one row (`uk_student_once`), return `409` to the second, and delete the second request's uploaded file from disk (pinned in Task 4).
2. **Invalid/oversized audio upload**: uploading `.mp4`, empty file, or > 30,000,000 bytes must fail with `415`/`422`/`413` before inserting a DB row and leave no orphan file on disk (pinned in Task 4).
3. **Homeroom teacher cross-class & student audio tampering**: teacher passing an unassigned `class_id` to `/api/teacher/scores` or another class's `submissionId` to `/api/audio/:submissionId`, or student calling `/api/audio/:submissionId`, must return `403` (pinned in Task 4 & Task 6).
4. **Excel re-import conflicts & sync**: cross-role `username` import fails that row without mutating DB; teacher re-import replaces old `story_teacher_classes`; student class change syncs `story_submissions.(school_id, grade, class_no)`; distinct school names create distinct `school_id`s (pinned in Task 3).
5. **Daemon crash recovery & batch rescore race**: `worker.js` startup resets stale `scoring` rows back to `pending`; admin batch rescore resets `completed`/`failed` rows to `pending` while skipping `scoring` rows (pinned in Task 5 & Task 7).

---

## File Structure

```
app/
├── backend/
│   ├── package.json
│   ├── .env.example
│   ├── server.js                      # Express app factory (createApp) + HTTP server entrypoint
│   ├── worker.js                      # Standalone DB-polling background scoring daemon entrypoint
│   ├── sql/schema.sql                 # MySQL 8 DDL (5 tables + default school seed)
│   ├── scripts/init-db.js             # Applies schema.sql + seeds default admin account
│   ├── config/db.js                   # mysql2/promise pool + transaction helper
│   ├── utils/
│   │   ├── password.js                # hashPassword / verifyPassword (crypto.scrypt)
│   │   ├── classUtil.js               # parseGrade, parseClassNo, formatClassKey, classKeyToLabel, parseTeacherClasses
│   │   ├── rankingUtil.js             # addCompetitionRank (1-2-2-4)
│   │   └── excelUtil.js               # findHeaderMapping, parseWorksheet, buildWorkbookBuffer
│   ├── middleware/
│   │   ├── auth.js                    # signToken, requireAuth, requireRole
│   │   └── loginRateLimit.js          # checkLoginLock, recordLoginFailure, clearLoginFailures
│   ├── services/
│   │   ├── authService.js             # login, getCurrentUser, changePassword
│   │   ├── importService.js           # importStudentsExcel, importTeachersExcel, buildTemplateBuffer
│   │   ├── submissionService.js       # getStudentSubmissionWithRank, createStudentSubmission, getAuthorizedAudioFile
│   │   ├── scoringClient.js           # evaluateAudioFile (multipart POST to story-soe)
│   │   ├── scoringWorkerService.js    # recoverStaleScoringRows, processNextPendingSubmission
│   │   ├── teacherService.js          # listTeacherClasses, getTeacherClassScores, exportTeacherClassScores
│   │   └── adminService.js            # queryAdminScores, exportAdminScores, batchRescore, resetSubmission, listClasses, listUsers, updateUserStatus, resetUserPassword
│   ├── routes/
│   │   ├── auth.js
│   │   ├── student.js
│   │   ├── teacher.js
│   │   ├── admin.js
│   │   └── audio.js
│   └── tests/
│       ├── helpers/testDb.js          # Creates isolated test DB & resets tables between tests
│       ├── utils.test.js
│       ├── auth.test.js
│       ├── import.test.js
│       ├── submission-worker.test.js
│       └── access-and-query.test.js
└── frontend/
    ├── package.json
    ├── vite.config.js
    ├── index.html
    └── src/
        ├── main.jsx
        ├── App.jsx
        ├── api/client.js
        ├── context/AuthContext.jsx
        ├── components/AudioPreviewModal.jsx
        └── pages/
            ├── LoginPage.jsx
            ├── StudentPage.jsx
            ├── TeacherPage.jsx
            ├── AdminLayout.jsx
            ├── AdminScoresPage.jsx
            ├── AdminImportPage.jsx
            └── AdminUsersPage.jsx
```

---

### Task 1: Backend Scaffold, MySQL Schema & Core Utilities

**Files:**
- Create: `app/backend/package.json`
- Create: `app/backend/.env.example`
- Create: `app/backend/sql/schema.sql`
- Create: `app/backend/scripts/init-db.js`
- Create: `app/backend/config/db.js`
- Create: `app/backend/utils/password.js`
- Create: `app/backend/utils/classUtil.js`
- Create: `app/backend/utils/rankingUtil.js`
- Create: `app/backend/utils/excelUtil.js`
- Test: `app/backend/tests/utils.test.js`

**Interfaces:**
- Produces:
  - `config/db.js`: `getPool()`, `query(sql, params)`, `withTransaction(fn)`, `closePool()`
  - `utils/password.js`: `hashPassword(plain: string) -> Promise<string>`, `verifyPassword(plain: string, stored: string) -> Promise<boolean>`
  - `utils/classUtil.js`: `parseGrade(raw) -> number | null`, `parseClassNo(raw) -> number | null`, `formatClassKey(grade, classNo) -> string`, `classKeyToLabel(classKey) -> string`, `parseTeacherClasses(raw, fallbackGrade?, fallbackClassNo?) -> Array<{ grade: number, classNo: number, classKey: string, className: string }>`
  - `utils/rankingUtil.js`: `addCompetitionRank(rows: Array<{ total_score: number | null, status: string }>) -> Array<row & { class_rank: number | null }>`
  - `utils/excelUtil.js`: `findHeaderMapping(headerRow, aliasMap) -> Record<string, number>`, `readWorkbookRows(buffer) -> Array<Array<any>>`, `buildWorkbookBuffer(sheetName, headers, rows) -> Buffer`

- [ ] **Step 1: Scaffold `app/backend/package.json`, `.env.example`, `sql/schema.sql`, `scripts/init-db.js`, and `config/db.js`**
  - `package.json`: dependencies `express` (^5.1.0), `mysql2` (^3.15.3), `cors` (^2.8.5), `compression` (^1.8.2), `multer` (^2.0.2), `xlsx` (^0.18.5), `jsonwebtoken` (^9.0.2), `dotenv` (^16.4.7). Scripts: `start`, `worker`, `init-db`, `test` (`node --test tests/*.test.js`).
  - `.env.example`: `PORT=3001`, `DB_HOST=127.0.0.1`, `DB_PORT=3306`, `DB_USER=root`, `DB_PASSWORD=`, `DB_NAME=ym_story`, `JWT_SECRET=change-me-in-production`, `SOE_API_URL=http://127.0.0.1:8765`, `WORKER_POLL_MS=2000`, `DEFAULT_ADMIN_USER=admin`, `DEFAULT_ADMIN_PASS=Admin@123456`.
  - `sql/schema.sql`: exact 5 tables from Spec Section 4 (`story_schools`, `story_users`, `story_classes`, `story_teacher_classes`, `story_submissions`) plus `INSERT IGNORE INTO story_schools (id, name) VALUES (1, '默认学校')`.
  - Install dependencies: Run `cd /Users/quanta/Downloads/demo/YMStory/app/backend && npm install`.

- [ ] **Step 2: Write failing unit tests in `app/backend/tests/utils.test.js`**
```js
const test = require("node:test");
const assert = require("node:assert/strict");
const { hashPassword, verifyPassword } = require("../utils/password");
const { parseGrade, parseClassNo, classKeyToLabel, parseTeacherClasses } = require("../utils/classUtil");
const { addCompetitionRank } = require("../utils/rankingUtil");
const { buildWorkbookBuffer, readWorkbookRows, findHeaderMapping } = require("../utils/excelUtil");

test("password hash/verify uses random salt and verifies accurately", async () => {
  const h1 = await hashPassword("123456");
  const h2 = await hashPassword("123456");
  assert.notEqual(h1, h2);
  assert.equal(await verifyPassword("123456", h1), true);
  assert.equal(await verifyPassword("wrong", h1), false);
});

test("classUtil parses numeric and Chinese grade/class labels and multi-class strings", () => {
  assert.equal(parseGrade("三年级"), 3);
  assert.equal(parseGrade("6"), 6);
  assert.equal(parseClassNo("二班"), 2);
  assert.equal(parseClassNo("12班"), 12);
  assert.equal(classKeyToLabel("3-1"), "三年级一班");
  const parsed = parseTeacherClasses("3-1、三年级二班, 4年级3班");
  assert.deepEqual(parsed.map((c) => c.classKey), ["3-1", "3-2", "4-3"]);
});

test("rankingUtil applies 1-2-2-4 standard competition ranking and excludes non-completed", () => {
  const ranked = addCompetitionRank([
    { id: 1, status: "completed", total_score: 92 },
    { id: 2, status: "completed", total_score: 90 },
    { id: 3, status: "completed", total_score: 90 },
    { id: 4, status: "completed", total_score: 88 },
    { id: 5, status: "pending", total_score: null },
    { id: 6, status: "not_submitted", total_score: null }
  ]);
  assert.deepEqual(ranked.map((r) => [r.id, r.class_rank]), [[1, 1], [2, 2], [3, 2], [4, 4], [5, null], [6, null]]);
});

test("excelUtil round-trips workbook and matches header aliases", () => {
  const buf = buildWorkbookBuffer("学生", ["学号", "姓名", "年级", "班级"], [["S001", "张三", "三年级", "1班"]]);
  const rows = readWorkbookRows(buf);
  const map = findHeaderMapping(rows[0], { username: ["用户名", "学号"], real_name: ["姓名"] });
  assert.equal(map.username, 0);
  assert.equal(map.real_name, 1);
  assert.equal(rows[1][0], "S001");
});
```

- [ ] **Step 3: Run test to verify it fails**
  - Run: `cd /Users/quanta/Downloads/demo/YMStory/app/backend && node --test tests/utils.test.js`
  - Expected: FAIL with `Cannot find module '../utils/password'`.

- [ ] **Step 4: Implement `utils/password.js`, `utils/classUtil.js`, `utils/rankingUtil.js`, and `utils/excelUtil.js`**
  - `password.js`: `crypto.scrypt` (64-byte key, 16-byte random hex salt, stored as `scrypt$<salt>$<hash>`) verified with `crypto.timingSafeEqual`.
  - `classUtil.js`: supports Arabic digits (`1`–`99`), Chinese numerals (`一`–`九十九`), `X年级`/`X班`, and `grade-classNo` pairs; deduplicates `parseTeacherClasses`.
  - `rankingUtil.js`: sorts completed rows by `Number(total_score) DESC`, assigns 1-2-2-4 ranks; non-completed rows receive `class_rank: null`.
  - `excelUtil.js`: uses `xlsx` to read first sheet as `header: 1` rows and write `.xlsx` buffers with trimmed canonical alias matching.

- [ ] **Step 5: Run tests to verify they pass**
  - Run: `cd /Users/quanta/Downloads/demo/YMStory/app/backend && node --test tests/utils.test.js`
  - Expected: PASS (4/4 tests).

---

### Task 2: Authentication, Login Rate Limiting & RBAC Middleware

**Files:**
- Create: `app/backend/middleware/loginRateLimit.js`
- Create: `app/backend/middleware/auth.js`
- Create: `app/backend/services/authService.js`
- Create: `app/backend/routes/auth.js`
- Create: `app/backend/tests/helpers/testDb.js`
- Test: `app/backend/tests/auth.test.js`

**Interfaces:**
- Consumes: `config/db.js`, `utils/password.js`
- Produces:
  - `middleware/auth.js`: `signToken(user) -> string`, `requireAuth(req, res, next)` (attaches `req.user` = `{ id, username, real_name, role, school_id, school_name, grade, class_no, classes }`), `requireRole(...roles)`
  - `services/authService.js`: `login({ username, password })`, `changePassword(userId, { oldPassword, newPassword })`
  - `routes/auth.js`: Express router mounted at `/api/auth` (`POST /login`, `GET /me`, `POST /change-password`)

- [ ] **Step 1: Create `app/backend/tests/helpers/testDb.js`**
  - Connects to MySQL using `DB_*` env vars with `DB_NAME=ym_story_test`, applies `sql/schema.sql`, and exports `setupTestDb()`, `resetTestDb()`, `teardownTestDb()`.

- [ ] **Step 2: Write failing tests in `app/backend/tests/auth.test.js`**
  - Verify `POST /api/auth/login`:
    - Valid credentials return `{ token, user }` without `password_hash`.
    - Wrong password and nonexistent username both return `401` with identical message `"用户名或密码错误"`.
    - 5 consecutive failures for the same username return `429` on the 6th attempt within 60 seconds.
    - Disabled user (`status = 1`) cannot log in (`403`) and an existing token for a newly disabled user is rejected by `requireAuth` (`403`).
  - Verify `POST /api/auth/change-password`: updates hash for `admin`/`teacher`, rejects wrong old password (`400`), rejects `student` (`403`).
  - Verify `requireRole("admin")` rejects `teacher`/`student` with `403`.

- [ ] **Step 3: Run test to verify it fails**
  - Run: `cd /Users/quanta/Downloads/demo/YMStory/app/backend && node --test tests/auth.test.js`
  - Expected: FAIL with missing modules.

- [ ] **Step 4: Implement `middleware/loginRateLimit.js`, `middleware/auth.js`, `services/authService.js`, and `routes/auth.js`**
  - `loginRateLimit.js`: in-memory map keyed by lowercase username tracking `{ count, lockedUntil }`; 5 failures lock for 60,000 ms; success clears entry.
  - `auth.js`: signs JWT with 12h expiry; `requireAuth` verifies Bearer token (also accepts `?token=` query param ONLY for `GET /api/audio/:submissionId` so HTML `<audio>` elements can stream authenticated audio cleanly), queries `story_users` by `id`, enforces `status === 0`.

- [ ] **Step 5: Run tests to verify they pass**
  - Run: `cd /Users/quanta/Downloads/demo/YMStory/app/backend && node --test tests/auth.test.js`
  - Expected: PASS.

---

### Task 3: Admin Excel Import & School/Class/Teacher/Student Association

**Files:**
- Create: `app/backend/services/importService.js`
- Create: `app/backend/routes/admin.js` (initial import & template endpoints)
- Test: `app/backend/tests/import.test.js`

**Interfaces:**
- Consumes: `config/db.js`, `utils/password.js`, `utils/classUtil.js`, `utils/excelUtil.js`, `middleware/auth.js`
- Produces:
  - `services/importService.js`:
    - `importStudentsExcel(buffer: Buffer) -> Promise<{ inserted, updated, failed, errors, generatedAccounts }>`
    - `importTeachersExcel(buffer: Buffer) -> Promise<{ inserted, updated, failed, errors, generatedAccounts }>`
    - `buildStudentTemplateBuffer() -> Buffer`
    - `buildTeacherTemplateBuffer() -> Buffer`
  - `routes/admin.js`: `GET /templates/students`, `GET /templates/teachers`, `POST /import/students`, `POST /import/teachers`

- [ ] **Step 1: Write failing tests in `app/backend/tests/import.test.js`**
  - Student Excel import creates `story_schools`, `story_classes`, and `story_users (role='student')`; blank password defaults to `"123456"` and is returned in `generatedAccounts`.
  - Teacher Excel import parses `"3-1、三年级二班"` into `story_classes`, `story_teacher_classes`, and `story_users.classes` JSON.
  - **Review Focus #4 (Multi-school)**: importing `"A小学"` `3-1` and `"B小学"` `3-1` creates two distinct `school_id`s and two distinct `story_classes` rows without collision.
  - **Review Focus #4 (Role conflict)**: importing a teacher whose `username` belongs to an existing student fails that row (`errors` contains row number & reason) and leaves the student row unchanged.
  - **Review Focus #4 (Teacher re-import replace)**: re-importing teacher with only `"3-1"` replaces previous `["3-1", "3-2"]` bindings in `story_teacher_classes` and `story_users.classes`.
  - **Review Focus #4 (Student class-change sync)**: re-importing a student who already has a `story_submissions` row from `3-1` to `3-2` updates both `story_users` and `story_submissions.(school_id, grade, class_no)` inside the transaction.
  - Re-importing existing user with blank password preserves existing `password_hash`.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `cd /Users/quanta/Downloads/demo/YMStory/app/backend && node --test tests/import.test.js`
  - Expected: FAIL with missing `importService`.

- [ ] **Step 3: Implement `services/importService.js` and import endpoints in `routes/admin.js`**
  - Runs each row (or batch) in a transaction via `withTransaction`; resolves/upserts `story_schools` by trimmed `school_name` (default `"默认学校"` -> `id=1`); upserts `story_classes` by `(school_id, grade, class_no)`; enforces role conflict check before update; replaces `story_teacher_classes` on teacher upsert; syncs `story_submissions.(school_id, grade, class_no)` on student class change.

- [ ] **Step 4: Run tests to verify they pass**
  - Run: `cd /Users/quanta/Downloads/demo/YMStory/app/backend && node --test tests/import.test.js`
  - Expected: PASS.

---

### Task 4: Student Single-Submission Audio Upload, Rank Status & Authenticated Audio Streaming

**Files:**
- Create: `app/backend/services/submissionService.js`
- Create: `app/backend/routes/student.js`
- Create: `app/backend/routes/audio.js`
- Test: `app/backend/tests/submission-worker.test.js` (Part 1: submission & audio auth tests)

**Interfaces:**
- Consumes: `config/db.js`, `utils/rankingUtil.js`, `middleware/auth.js`
- Produces:
  - `services/submissionService.js`:
    - `ALLOWED_AUDIO_EXTS` (`new Set([".mp3", ".wav", ".m4a"])`), `MAX_AUDIO_BYTES` (`30_000_000`)
    - `getStudentSubmissionWithRank(studentUser) -> Promise<{ status, submission?, rank?, scoredCount?, classTotalCount? }>`
    - `createStudentSubmission(studentUser, file) -> Promise<submissionRow>`
    - `getAuthorizedAudioFile(submissionId, actorUser) -> Promise<{ absolutePath, originalFilename, mimeType }>`
  - `routes/student.js`: `GET /submission`, `POST /submission`
  - `routes/audio.js`: `GET /:submissionId` (supports HTTP `Range` streaming)

- [ ] **Step 1: Write failing tests in `app/backend/tests/submission-worker.test.js` (Part 1)**
  - `GET /api/student/submission` returns `{ status: "not_submitted" }` before upload.
  - `POST /api/student/submission` accepts valid `.mp3`, saves under `uploads/<school_id>/<grade>-<class_no>/`, inserts `status = 'pending'`, returns `201`.
  - **Review Focus #1 (Concurrent double-submit)**: two concurrent `createStudentSubmission` calls for the same student result in one `201`/success and one `409` (`CONFLICT`), with the rejected request's temp/uploaded file deleted from disk.
  - **Review Focus #2 (Invalid/oversized audio)**: `.mp4` extension returns `415`, 0-byte file returns `422`, > 30,000,000 bytes returns `413`; no DB row or orphan file left behind.
  - `GET /api/student/submission` when `completed` returns `total_score`, `fyjzd`, `fylld`, `yydc`, and accurate 1-2-2-4 `class_rank` matching class peers.
  - **Review Focus #3 (Audio auth)**: `GET /api/audio/:id` returns `200`/`206` for `admin` and assigned `teacher`, `403` for another class's `teacher`, and `403` for `student`.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `cd /Users/quanta/Downloads/demo/YMStory/app/backend && node --test tests/submission-worker.test.js`
  - Expected: FAIL with missing `submissionService`.

- [ ] **Step 3: Implement `services/submissionService.js`, `routes/student.js`, and `routes/audio.js`**
  - Use `multer.diskStorage` writing to `uploads/tmp/` first with `limits: { fileSize: 30_000_000 }`, validate extension/size, move to `uploads/<school_id>/<grade>-<class_no>/<student_id>_<timestamp><ext>`, insert into `story_submissions`; on `ER_DUP_ENTRY` (`uk_student_once`), `fs.promises.unlink` the file and throw a `409` error.
  - `routes/audio.js`: validates `Range` header and streams file with `Accept-Ranges: bytes` after `getAuthorizedAudioFile` passes.

- [ ] **Step 4: Run tests to verify they pass**
  - Run: `cd /Users/quanta/Downloads/demo/YMStory/app/backend && node --test tests/submission-worker.test.js`
  - Expected: PASS.

---

### Task 5: DB-Polling Background Scoring Daemon (`worker.js`) & `story-soe` Client

**Files:**
- Create: `app/backend/services/scoringClient.js`
- Create: `app/backend/services/scoringWorkerService.js`
- Create: `app/backend/worker.js`
- Modify: `app/backend/tests/submission-worker.test.js` (Part 2: daemon & client tests)

**Interfaces:**
- Consumes: `config/db.js`
- Produces:
  - `services/scoringClient.js`: `evaluateAudioFile({ filePath, originalFilename, sessionId, soeApiUrl?, scoreCoeff?, timeoutMs? }) -> Promise<{ totalScore, fyjzd, fylld, yydc, pronAccuracy, pronFluency, suggestedScore, transcript, analysis, rawResponse }>`
  - `services/scoringWorkerService.js`:
    - `recoverStaleScoringRows() -> Promise<number>`
    - `processNextPendingSubmission(evaluatorFn?) -> Promise<{ processed: boolean, submissionId?: number, status?: string }>`
  - `worker.js`: standalone Node daemon script that calls `recoverStaleScoringRows()` on startup, then loops `processNextPendingSubmission()` serially with `WORKER_POLL_MS` (default 2000 ms) delay when idle, handling `SIGINT`/`SIGTERM` gracefully.

- [ ] **Step 1: Add failing daemon tests to `app/backend/tests/submission-worker.test.js` (Part 2)**
  - `processNextPendingSubmission` with a mocked `evaluatorFn` returning `story-soe` `view=story` payload claims the oldest `pending` row (`submitted_at ASC, id ASC`), writes `total_score`, `fyjzd`, `fylld`, `yydc`, `pron_accuracy`, `pron_fluency`, `suggested_score`, `transcript`, `analysis_json`, `raw_response_json`, sets `status = 'completed'` and non-null `scored_at`.
  - When `evaluatorFn` throws an error (e.g. `"音频损坏或无可评测中文语音"`), updates row to `status = 'failed'` and persists `error_message`.
  - **Review Focus #5 (Daemon crash recovery)**: `recoverStaleScoringRows()` resets rows stuck in `status = 'scoring'` back to `status = 'pending'` and leaves `completed`/`failed` rows untouched.
  - `scoringClient.evaluateAudioFile` posts multipart form (`file`, `RefText=""`, `ScoreCoeff="2"`, `SessionId`) to a local mock HTTP server at `/v1/evaluate?view=story` and maps `Work`, `Response`, and `Analysis` fields accurately.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `cd /Users/quanta/Downloads/demo/YMStory/app/backend && node --test tests/submission-worker.test.js`
  - Expected: FAIL with missing `scoringClient`/`scoringWorkerService`.

- [ ] **Step 3: Implement `services/scoringClient.js`, `services/scoringWorkerService.js`, and `worker.js`**
  - `scoringClient.js`: uses Node 20 built-in `fetch`, `FormData`, and `Blob` (no extra HTTP library needed), with `AbortSignal.timeout(timeoutMs)` (default 180,000 ms). Parses `story-soe` error responses (`Response.Error.Message`) into readable error messages.
  - `scoringWorkerService.js`: atomic claim `UPDATE story_submissions SET status = 'scoring', error_message = NULL WHERE id = ? AND status = 'pending'` before calling evaluator.

- [ ] **Step 4: Run tests to verify they pass**
  - Run: `cd /Users/quanta/Downloads/demo/YMStory/app/backend && node --test tests/submission-worker.test.js`
  - Expected: PASS.

---

### Task 6: Homeroom Teacher Class-Isolated Scores, Rankings & Export

**Files:**
- Create: `app/backend/services/teacherService.js`
- Create: `app/backend/routes/teacher.js`
- Test: `app/backend/tests/access-and-query.test.js` (Part 1: teacher isolation & export tests)

**Interfaces:**
- Consumes: `config/db.js`, `utils/rankingUtil.js`, `utils/excelUtil.js`, `middleware/auth.js`
- Produces:
  - `services/teacherService.js`:
    - `listTeacherClasses(teacherId) -> Promise<Array<{ id, school_id, school_name, grade, class_no, class_key, class_name }>>`
    - `getTeacherClassScores(teacherId, requestedClassId?) -> Promise<{ classInfo, summary, rows }>`
    - `exportTeacherClassScores(teacherId, requestedClassId?) -> Promise<{ filename, buffer }>`
  - `routes/teacher.js`: `GET /classes`, `GET /scores`, `GET /scores/export`

- [ ] **Step 1: Write failing tests in `app/backend/tests/access-and-query.test.js` (Part 1)**
  - Teacher assigned to `3-1` sees all active (`status = 0`) students in `3-1` (both submitted and unsubmitted), with accurate 1-2-2-4 ranks and summary stats (`totalStudents`, `submittedCount`, `scoredCount`, `unsubmittedCount`, `avgScore`, `maxScore`).
  - Disabled student (`status = 1`) in `3-1` is excluded from teacher's list, totals, rankings, and Excel export.
  - **Review Focus #3 (Cross-class tampering)**: teacher assigned only to `3-1` requesting `class_id` of `3-2` receives `403 Forbidden` on both `/api/teacher/scores` and `/api/teacher/scores/export`.
  - Excel export returns a valid `.xlsx` buffer containing only `3-1` students with columns: 班级排名、姓名、用户名、状态、总分、发音准确度、流利度、综合表达、提交时间.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `cd /Users/quanta/Downloads/demo/YMStory/app/backend && node --test tests/access-and-query.test.js`
  - Expected: FAIL with missing `teacherService`.

- [ ] **Step 3: Implement `services/teacherService.js` and `routes/teacher.js`**
  - Always resolve allowed classes from `story_teacher_classes JOIN story_classes WHERE teacher_id = ?`; if `requestedClassId` is provided and not in allowed list, throw `403`. Default to first assigned class when omitted.

- [ ] **Step 4: Run tests to verify they pass**
  - Run: `cd /Users/quanta/Downloads/demo/YMStory/app/backend && node --test tests/access-and-query.test.js`
  - Expected: PASS.

---

### Task 7: Admin Multi-Filter Scores, Batch Rescore, Reset, User Management & Server Assembly

**Files:**
- Create: `app/backend/services/adminService.js`
- Modify: `app/backend/routes/admin.js` (add scores, export, batch rescore, reset submission, classes, users endpoints)
- Create: `app/backend/server.js`
- Modify: `app/backend/tests/access-and-query.test.js` (Part 2: admin filters, batch rescore, reset, export, user management)

**Interfaces:**
- Consumes: `config/db.js`, `utils/rankingUtil.js`, `utils/excelUtil.js`, `utils/password.js`, `middleware/auth.js`, all routes
- Produces:
  - `services/adminService.js`:
    - `queryAdminScores(filters) -> Promise<{ total, page, pageSize, rows }>` (filters: `schoolId`, `grade`, `classNo`, `classId`, `student`, `teacherId`, `status`, `startTime`, `endTime`, `minScore`, `maxScore`, `sortBy`, `sortOrder`, `page`, `pageSize`)
    - `exportAdminScores(filters) -> Promise<{ filename, buffer }>`
    - `batchRescoreSubmissions(submissionIds: number[]) -> Promise<{ queuedCount, skippedScoringIds, notFoundIds }>`
    - `resetStudentSubmission(submissionId: number) -> Promise<{ deleted: true }>`
    - `listClassesWithSummary()`, `listUsers(filters)`, `updateUserStatus(userId, status)`, `resetUserPassword(userId, newPassword)`
  - `server.js`: exports `createApp()` and starts listening on `PORT` (default `3001`) when run directly; mounts `/api/auth`, `/api/student`, `/api/teacher`, `/api/admin`, `/api/audio`, and `/api/health`.

- [ ] **Step 1: Add failing admin tests to `app/backend/tests/access-and-query.test.js` (Part 2)**
  - `queryAdminScores` filters accurately by `classId`, `student` (fuzzy name/username), `teacherId` (students in that teacher's classes), `status` (including `not_submitted`), `startTime`–`endTime`, and `minScore`–`maxScore`, and includes each student's `class_rank` and assigned teacher name(s).
  - `exportAdminScores` respects active filters and returns a valid `.xlsx` buffer.
  - **Review Focus #5 (Batch rescore)**: `batchRescoreSubmissions([completedId, failedId, scoringId])` resets `completedId` and `failedId` to `status = 'pending'`, clears `error_message` and `scored_at`, returns `queuedCount: 2` and `skippedScoringIds: [scoringId]` without touching the `scoring` row.
  - `resetStudentSubmission(id)` deletes the `story_submissions` row and removes the audio file on disk so the student can submit again; rejects `status = 'scoring'` with `409`.
  - `updateUserStatus` disables/enables a student and immediately excludes disabled students from score queries/rankings.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `cd /Users/quanta/Downloads/demo/YMStory/app/backend && node --test tests/access-and-query.test.js`
  - Expected: FAIL with missing `adminService`.

- [ ] **Step 3: Implement `services/adminService.js`, complete `routes/admin.js`, and create `server.js`**
  - Compute per-class rankings across active students before applying admin row filters so each student's displayed/exported `class_rank` reflects their true class rank even when filtered by score range or name.
  - Wire unified JSON error handler in `server.js` (handling `multer` `LIMIT_FILE_SIZE` -> `413` and custom `statusCode` errors).

- [ ] **Step 4: Run full backend test suite to verify all tests pass**
  - Run: `cd /Users/quanta/Downloads/demo/YMStory/app/backend && npm test`
  - Expected: PASS (all 5 test suites green).

---

### Task 8: Frontend Scaffold, Auth Flow, Login & Minimalist Student Upload Page

**Files:**
- Create: `app/frontend/package.json`
- Create: `app/frontend/vite.config.js`
- Create: `app/frontend/index.html`
- Create: `app/frontend/src/main.jsx`
- Create: `app/frontend/src/api/client.js`
- Create: `app/frontend/src/context/AuthContext.jsx`
- Create: `app/frontend/src/App.jsx`
- Create: `app/frontend/src/pages/LoginPage.jsx`
- Create: `app/frontend/src/pages/StudentPage.jsx`

**Interfaces:**
- Consumes: Backend `/api/auth/*`, `/api/student/submission`
- Produces:
  - `api/client.js`: Axios instance with `Authorization: Bearer <token>` interceptor and `401` logout/redirect handler.
  - `context/AuthContext.jsx`: `AuthProvider`, `useAuth()` -> `{ user, token, loading, login, logout }`.
  - `StudentPage.jsx`: exact 4 states from Spec Section 5.3:
    1. `not_submitted`: clean Ant Design `Upload.Dragger` (`.mp3,.wav,.m4a`, <= 30 MB) + "提交作品" button (with one-time submission reminder).
    2. `pending` / `scoring`: "文件上传完成，系统正在评分，请稍候…" with `Spin`, polling `GET /api/student/submission` every 3000 ms.
    3. `completed`: displays `total_score`, sub-scores (`fyjzd`, `fylld`, `yydc`), and `class_rank` ("班级第 X 名 / 已评 Y 人").
    4. `failed`: "系统评分遇到异常，请联系班主任或管理员处理".

- [ ] **Step 1: Scaffold `app/frontend` with Vite 5 + React 18 + Ant Design 5 + React Router 7 + Axios**
  - `vite.config.js`: proxy `/api` to `http://127.0.0.1:3001`.
  - Run `cd /Users/quanta/Downloads/demo/YMStory/app/frontend && npm install`.

- [ ] **Step 2: Implement `api/client.js`, `context/AuthContext.jsx`, `LoginPage.jsx`, `StudentPage.jsx`, and `App.jsx` role-based routes**
  - `App.jsx` redirects logged-in users automatically by role: `student` -> `/student`, `teacher` -> `/teacher`, `admin` -> `/admin/scores`; blocks cross-role route access.
  - `main.jsx` wraps app with Ant Design `ConfigProvider` (`locale={zhCN}`).

- [ ] **Step 3: Verify frontend builds cleanly**
  - Run: `cd /Users/quanta/Downloads/demo/YMStory/app/frontend && npm run build`
  - Expected: PASS with `dist/` built and zero errors.

---

### Task 9: Homeroom Teacher Portal & Admin Portal UI + End-to-End Verification

**Files:**
- Create: `app/frontend/src/components/AudioPreviewModal.jsx`
- Create: `app/frontend/src/pages/TeacherPage.jsx`
- Create: `app/frontend/src/pages/AdminLayout.jsx`
- Create: `app/frontend/src/pages/AdminScoresPage.jsx`
- Create: `app/frontend/src/pages/AdminImportPage.jsx`
- Create: `app/frontend/src/pages/AdminUsersPage.jsx`
- Modify: `app/frontend/src/App.jsx` (wire real `TeacherPage` and `AdminLayout` sub-routes)

**Interfaces:**
- Consumes: Backend `/api/teacher/*`, `/api/admin/*`, `/api/audio/:submissionId`, `/api/auth/change-password`
- Produces:
  - `AudioPreviewModal.jsx`: modal with `<audio controls src="/api/audio/:id?token=...">` and AI transcript display (`transcript` + long pauses/pitch info if present).
  - `TeacherPage.jsx`: class switcher (when teacher has >1 class), summary statistic cards, full class ranking table (including unsubmitted), audio/transcript preview, change-password modal, and "导出本班成绩 Excel" button.
  - `AdminScoresPage.jsx`: filter bar (class, student search, teacher dropdown, status, submit time range, min/max score), selectable table rows, "批量重新评分" button (`POST /api/admin/submissions/rescore`), per-row "试听/转写" and "重置提交资格" (Popconfirm), "导出筛选成绩 Excel" button.
  - `AdminImportPage.jsx`: Student & Teacher Excel upload cards, template download buttons, import summary & error table, downloadable generated-credentials Excel, and class-teacher-student mapping overview table.
  - `AdminUsersPage.jsx`: user table with role/class/keyword filter, enable/disable toggle, and reset-password modal.

- [ ] **Step 1: Implement `AudioPreviewModal.jsx` and `TeacherPage.jsx`**
- [ ] **Step 2: Implement `AdminLayout.jsx`, `AdminScoresPage.jsx`, `AdminImportPage.jsx`, `AdminUsersPage.jsx`, and wire into `App.jsx`**
- [ ] **Step 3: Run frontend production build and backend full test suite**
  - Run: `cd /Users/quanta/Downloads/demo/YMStory/app/frontend && npm run build && cd /Users/quanta/Downloads/demo/YMStory/app/backend && npm test`
  - Expected: Frontend build succeeds with zero errors; all backend tests pass.
- [ ] **Step 4: Run live end-to-end smoke check (DB init + server + worker + real `story-soe` check if running)**
  - Run `init-db.js` against local MySQL, verify `/api/health`, login as admin, and verify all static assets/routes load cleanly.
