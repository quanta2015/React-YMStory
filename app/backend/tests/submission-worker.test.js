"use strict";

const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const os = require("os");
const express = require("express");
const { db, setupTestDb, resetTestDb, teardownTestDb } = require("./helpers/testDb");
const { buildWorkbookBuffer } = require("../utils/excelUtil");
const { hashPassword } = require("../utils/password");
const { importStudentsExcel, importTeachersExcel } = require("../services/importService");
const { signToken } = require("../middleware/auth");
const { createStudentSubmission, UPLOAD_ROOT } = require("../services/submissionService");
const studentRouter = require("../routes/student");
const audioRouter = require("../routes/audio");

let server;
let baseUrl;
let adminToken;
let teacher1Token;
let teacher2Token;
let student1Token;
let student1User;

before(async () => {
  await setupTestDb();
  const app = express();
  app.use(express.json());
  app.use("/api/student", studentRouter);
  app.use("/api/audio", audioRouter);
  app.use((err, req, res, _next) => {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ message: "音频文件不能超过 30 MB" });
    }
    return res.status(err.statusCode || 500).json({ message: err.message || "服务器内部错误" });
  });
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await teardownTestDb();
});

beforeEach(async () => {
  await resetTestDb();
  const adminHash = await hashPassword("Admin@123456");
  await db.query(
    `INSERT INTO story_users (school_id, school_name, real_name, username, password_hash, role, status)
     VALUES (1, '默认学校', '管理员', 'admin', ?, 'admin', 0)`,
    [adminHash]
  );
  await importStudentsExcel(
    buildWorkbookBuffer("学生", ["年级", "班级", "姓名", "用户名"], [
      ["3", "1", "小明", "s1"],
      ["3", "1", "小红", "s2"],
      ["3", "2", "小刚", "s3"]
    ])
  );
  await importTeachersExcel(
    buildWorkbookBuffer("教师", ["姓名", "用户名", "管理班级"], [
      ["一班老师", "t1", "3-1"],
      ["二班老师", "t2", "3-2"]
    ])
  );

  const users = await db.query("SELECT * FROM story_users");
  const byName = Object.fromEntries(users.map((u) => [u.username, u]));
  adminToken = signToken(byName.admin);
  teacher1Token = signToken(byName.t1);
  teacher2Token = signToken(byName.t2);
  student1Token = signToken(byName.s1);
  student1User = byName.s1;
});

test("student gets not_submitted, uploads once, and concurrent double-submit returns 409 without orphan file", async () => {
  const beforeRes = await fetch(`${baseUrl}/api/student/submission`, {
    headers: { Authorization: `Bearer ${student1Token}` }
  });
  assert.equal(beforeRes.status, 200);
  const beforeData = await beforeRes.json();
  assert.equal(beforeData.status, "not_submitted");

  // Concurrent double-submit directly at service layer
  const tmp1 = path.join(os.tmpdir(), `story-test-1-${Date.now()}.mp3`);
  const tmp2 = path.join(os.tmpdir(), `story-test-2-${Date.now()}.mp3`);
  fs.writeFileSync(tmp1, Buffer.from("ID3dummy-audio-1"));
  fs.writeFileSync(tmp2, Buffer.from("ID3dummy-audio-2"));

  const results = await Promise.allSettled([
    createStudentSubmission(
      student1User,
      {
        path: tmp1,
        originalname: "story1.mp3",
        mimetype: "audio/mpeg",
        size: 16
      },
      "狐假虎威"
    ),
    createStudentSubmission(
      student1User,
      {
        path: tmp2,
        originalname: "story2.mp3",
        mimetype: "audio/mpeg",
        size: 16
      },
      "守株待兔"
    )
  ]);

  const fulfilled = results.filter((r) => r.status === "fulfilled");
  const rejected = results.filter((r) => r.status === "rejected");
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.statusCode, 409);

  // Neither temp file should linger; only the 1 saved submission file exists
  assert.equal(fs.existsSync(tmp1), false);
  assert.equal(fs.existsSync(tmp2), false);
  const savedAbs = path.join(UPLOAD_ROOT, fulfilled[0].value.stored_path);
  assert.equal(fs.existsSync(savedAbs), true);
  fs.unlinkSync(savedAbs);
});

test("invalid extension and empty audio file are rejected before DB insert", async () => {
  const badForm = new FormData();
  badForm.append("file", new Blob([Buffer.from("not-audio")], { type: "video/mp4" }), "video.mp4");
  const r415 = await fetch(`${baseUrl}/api/student/submission`, {
    method: "POST",
    headers: { Authorization: `Bearer ${student1Token}` },
    body: badForm
  });
  assert.equal(r415.status, 415);

  const emptyForm = new FormData();
  emptyForm.append("work_title", "空白测试");
  emptyForm.append("file", new Blob([], { type: "audio/mpeg" }), "empty.mp3");
  const r422 = await fetch(`${baseUrl}/api/student/submission`, {
    method: "POST",
    headers: { Authorization: `Bearer ${student1Token}` },
    body: emptyForm
  });
  assert.equal(r422.status, 422);

  const missingTitleForm = new FormData();
  missingTitleForm.append("work_title", "   ");
  missingTitleForm.append("file", new Blob([Buffer.from("ID3audio")], { type: "audio/mpeg" }), "valid.mp3");
  const r400Missing = await fetch(`${baseUrl}/api/student/submission`, {
    method: "POST",
    headers: { Authorization: `Bearer ${student1Token}` },
    body: missingTitleForm
  });
  assert.equal(r400Missing.status, 400);

  const longTitleForm = new FormData();
  longTitleForm.append("work_title", "故".repeat(101));
  longTitleForm.append("file", new Blob([Buffer.from("ID3audio")], { type: "audio/mpeg" }), "valid.mp3");
  const r400Long = await fetch(`${baseUrl}/api/student/submission`, {
    method: "POST",
    headers: { Authorization: `Bearer ${student1Token}` },
    body: longTitleForm
  });
  assert.equal(r400Long.status, 400);

  const rows = await db.query("SELECT * FROM story_submissions");
  assert.equal(rows.length, 0);
});

test("student submission returns class rank when completed and audio endpoint enforces strict RBAC", async () => {
  const form = new FormData();
  form.append("work_title", "  《狐假虎威》  ");
  form.append("file", new Blob([Buffer.from("ID3test-audio-bytes")], { type: "audio/mpeg" }), "my_story.mp3");
  const uploadRes = await fetch(`${baseUrl}/api/student/submission`, {
    method: "POST",
    headers: { Authorization: `Bearer ${student1Token}` },
    body: form
  });
  assert.equal(uploadRes.status, 201);
  const uploadData = await uploadRes.json();
  assert.equal(uploadData.submission.work_title, "《狐假虎威》");
  const subId = uploadData.submission.id;

  // Mark s1 (88.5) and s2 (92.0) completed
  const [s2] = await db.query("SELECT id FROM story_users WHERE username = 's2'");
  await db.query(
    `UPDATE story_submissions SET status = 'completed', total_score = 88.50, fyjzd = 45.00, fylld = 25.50, yydc = 18.00, scored_at = NOW()
     WHERE id = ?`,
    [subId]
  );
  await db.query(
    `INSERT INTO story_submissions (student_id, school_id, grade, class_no, original_filename, stored_path, file_size, status, total_score, scored_at)
     VALUES (?, 1, 3, 1, 's2.mp3', '1/3-1/s2.mp3', 100, 'completed', 92.00, NOW())`,
    [s2.id]
  );

  const statusRes = await fetch(`${baseUrl}/api/student/submission`, {
    headers: { Authorization: `Bearer ${student1Token}` }
  });
  const statusData = await statusRes.json();
  assert.equal(statusData.status, "completed");
  assert.equal(statusData.submission.work_title, "《狐假虎威》");
  assert.equal(statusData.submission.total_score, 88.5);
  assert.equal(statusData.class_rank, 2);
  assert.equal(statusData.scored_count, 2);
  assert.equal(statusData.class_total_count, 2);

  // Audio auth: admin 200, teacher1 (3-1) 200, teacher2 (3-2) 403, student1 403
  const rAdmin = await fetch(`${baseUrl}/api/audio/${subId}`, { headers: { Authorization: `Bearer ${adminToken}` } });
  const rT1 = await fetch(`${baseUrl}/api/audio/${subId}`, { headers: { Authorization: `Bearer ${teacher1Token}` } });
  const rT2 = await fetch(`${baseUrl}/api/audio/${subId}`, { headers: { Authorization: `Bearer ${teacher2Token}` } });
  const rStu = await fetch(`${baseUrl}/api/audio/${subId}`, { headers: { Authorization: `Bearer ${student1Token}` } });
  assert.equal(rAdmin.status, 200);
  assert.equal(rT1.status, 200);
  assert.equal(rT2.status, 403);
  assert.equal(rStu.status, 403);

  // Cleanup uploaded test file
  const [row] = await db.query("SELECT stored_path FROM story_submissions WHERE id = ?", [subId]);
  const abs = path.join(UPLOAD_ROOT, row.stored_path);
  if (fs.existsSync(abs)) fs.unlinkSync(abs);
});

test("scoring worker claims pending submission, saves scores, records failures, and recovers stale scoring rows", async () => {
  const { recoverStaleScoringRows, processNextPendingSubmission } = require("../services/scoringWorkerService");

  const [s1] = await db.query("SELECT id FROM story_users WHERE username = 's1'");
  const [s2] = await db.query("SELECT id FROM story_users WHERE username = 's2'");

  const rel1 = "1/3-1/worker_test_1.mp3";
  const rel2 = "1/3-1/worker_test_2.mp3";
  const abs1 = path.join(UPLOAD_ROOT, rel1);
  const abs2 = path.join(UPLOAD_ROOT, rel2);
  fs.mkdirSync(path.dirname(abs1), { recursive: true });
  fs.writeFileSync(abs1, Buffer.from("ID3audio1"));
  fs.writeFileSync(abs2, Buffer.from("ID3audio2"));

  try {
    const ins1 = await db.query(
      `INSERT INTO story_submissions (student_id, school_id, grade, class_no, original_filename, stored_path, file_size, status)
       VALUES (?, 1, 3, 1, 'w1.mp3', ?, 10, 'scoring')`,
      [s1.id, rel1]
    );
    const ins2 = await db.query(
      `INSERT INTO story_submissions (student_id, school_id, grade, class_no, original_filename, stored_path, file_size, status)
       VALUES (?, 1, 3, 1, 'w2.mp3', ?, 10, 'pending')`,
      [s2.id, rel2]
    );

    // Review Focus #5: startup recovery resets stale 'scoring' back to 'pending'
    const recovered = await recoverStaleScoringRows();
    assert.equal(recovered, 1);

    // During SOE restart the queue must survive without marking any job failed.
    const waiting = await processNextPendingSubmission(async () => {
      throw new Error("unavailable");
    }, async () => false);
    assert.equal(waiting.processed, false);
    const [queued] = await db.query("SELECT COUNT(*) AS n FROM story_submissions WHERE status='pending'");
    assert.equal(Number(queued.n), 2);

    // First run processes oldest pending (s1) successfully
    const r1 = await processNextPendingSubmission(async () => ({
      totalScore: 87.65,
      fyjzd: 44.1,
      fylld: 26.55,
      yydc: 17.0,
      pronAccuracy: 88.2,
      pronFluency: 0.885,
      suggestedScore: 85.0,
      transcript: "从前有一只小兔子",
      analysis: { ScoringVersion: "story-v2", LongPauses: [] },
      rawResponse: { Response: { Status: "Finished" } }
    }));
    assert.equal(r1.processed, true);
    assert.equal(r1.submissionId, ins1.insertId);
    assert.equal(r1.status, "completed");

    const [row1] = await db.query("SELECT * FROM story_submissions WHERE id = ?", [ins1.insertId]);
    assert.equal(row1.status, "completed");
    assert.equal(Number(row1.total_score), 87.65);
    assert.equal(row1.transcript, "从前有一只小兔子");
    assert.ok(row1.scored_at);

    // Second run simulates failure on s2
    const r2 = await processNextPendingSubmission(async () => {
      throw new Error("音频损坏或无可评测中文语音");
    });
    assert.equal(r2.processed, true);
    assert.equal(r2.submissionId, ins2.insertId);
    assert.equal(r2.status, "failed");

    const [row2] = await db.query("SELECT status, error_message FROM story_submissions WHERE id = ?", [ins2.insertId]);
    assert.equal(row2.status, "failed");
    assert.match(row2.error_message, /音频损坏/);

    // Idle poll returns processed: false
    const r3 = await processNextPendingSubmission(async () => {
      throw new Error("should not be called");
    });
    assert.equal(r3.processed, false);
  } finally {
    if (fs.existsSync(abs1)) fs.unlinkSync(abs1);
    if (fs.existsSync(abs2)) fs.unlinkSync(abs2);
  }
});

test("scoringClient posts multipart file to story-soe /v1/evaluate?view=story and maps scores", async () => {
  const { evaluateAudioFile } = require("../services/scoringClient");
  const mockApp = express();
  mockApp.post("/v1/evaluate", (req, res) => {
    assert.equal(req.query.view, "story");
    res.json({
      Response: {
        Status: "Finished",
        PronAccuracy: 90.0,
        PronFluency: 0.9,
        SuggestedScore: 88.0
      },
      Work: {
        score: 89.6,
        fyjzd: 45.0,
        fylld: 27.0,
        yydc: 17.6
      },
      Analysis: {
        Transcript: "很久很久以前",
        LongPauses: [],
        PitchRangeSemitones: 6.5
      }
    });
  });

  let mockServer;
  let mockUrl;
  await new Promise((resolve) => {
    mockServer = mockApp.listen(0, "127.0.0.1", () => {
      mockUrl = `http://127.0.0.1:${mockServer.address().port}`;
      resolve();
    });
  });

  const tmpAudio = path.join(os.tmpdir(), `soe-client-${Date.now()}.mp3`);
  fs.writeFileSync(tmpAudio, Buffer.from("ID3fake"));
  try {
    const out = await evaluateAudioFile({
      filePath: tmpAudio,
      originalFilename: "story.mp3",
      sessionId: "sub_99",
      soeApiUrl: mockUrl
    });
    assert.equal(out.totalScore, 89.6);
    assert.equal(out.fyjzd, 45.0);
    assert.equal(out.fylld, 27.0);
    assert.equal(out.yydc, 17.6);
    assert.equal(out.transcript, "很久很久以前");
  } finally {
    if (fs.existsSync(tmpAudio)) fs.unlinkSync(tmpAudio);
    await new Promise((resolve) => mockServer.close(resolve));
  }
});
