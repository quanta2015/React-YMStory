"use strict";

const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { db, setupTestDb, resetTestDb, teardownTestDb } = require("./helpers/testDb");
const { buildWorkbookBuffer } = require("../utils/excelUtil");
const { importStudentsExcel, importTeachersExcel } = require("../services/importService");
const { batchRescoreSubmissions, queryAdminScores, listUsers } = require("../services/adminService");
const { signToken } = require("../middleware/auth");
const { createApp } = require("../server");

let server;
let baseUrl;
let adminToken;
let studentToken;

before(async () => {
  await setupTestDb();
  const app = createApp();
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
  await db.query(
    `INSERT INTO story_users (school_id, school_name, real_name, username, password_hash, role, status)
     VALUES (1, '默认学校', '管理员', 'admin', 'scrypt$00$00', 'admin', 0)`
  );
  await importStudentsExcel(
    buildWorkbookBuffer("学生", ["年级", "班级", "姓名", "用户名"], [["3", "1", "张三", "s1"]])
  );
  const users = await db.query("SELECT * FROM story_users");
  const byName = Object.fromEntries(users.map((u) => [u.username, u]));
  adminToken = signToken(byName.admin);
  studentToken = signToken(byName.s1);
});

test("Fix #5 & #6: teacher import rejects partial invalid class tokens and supports separate 年级+班级 columns", async () => {
  const badBuf = buildWorkbookBuffer("教师", ["姓名", "用户名", "管理班级"], [["张老师", "t_bad", "3-1、无效班级"]]);
  const badRes = await importTeachersExcel(badBuf);
  assert.equal(badRes.inserted, 0);
  assert.equal(badRes.failed, 1);

  const splitBuf = buildWorkbookBuffer("教师", ["姓名", "用户名", "年级", "班级"], [["李老师", "t_split", "三年级", "2班"]]);
  const splitRes = await importTeachersExcel(splitBuf);
  assert.equal(splitRes.inserted, 1);
  assert.equal(splitRes.failed, 0);
  const [t] = await db.query("SELECT classes FROM story_users WHERE username = 't_split'");
  const cls = typeof t.classes === "string" ? JSON.parse(t.classes) : t.classes;
  assert.deepEqual(cls, ["3-2"]);
});

test("Fix #3: batchRescore clears stale scores so pending rows do not match minScore or show stale scores", async () => {
  const [s1] = await db.query("SELECT id FROM story_users WHERE username = 's1'");
  const ins = await db.query(
    `INSERT INTO story_submissions (student_id, school_id, grade, class_no, original_filename, stored_path, file_size, status, total_score, fyjzd, fylld, yydc, transcript, scored_at)
     VALUES (?, 1, 3, 1, 's1.mp3', '1/3-1/s1.mp3', 100, 'completed', 95.00, 48.00, 28.00, 19.00, '旧文本', NOW())`,
    [s1.id]
  );

  await batchRescoreSubmissions([ins.insertId]);

  const [sub] = await db.query("SELECT status, total_score, fyjzd, transcript FROM story_submissions WHERE id = ?", [ins.insertId]);
  assert.equal(sub.status, "pending");
  assert.equal(sub.total_score, null);
  assert.equal(sub.fyjzd, null);
  assert.equal(sub.transcript, null);

  const highScores = await queryAdminScores({ minScore: 90 });
  assert.equal(highScores.total, 0);
});

test("Fix #9: invalid non-numeric page/pageSize does not crash listUsers or queryAdminScores", async () => {
  const usersRes = await listUsers({ page: "abc", pageSize: "xyz" });
  assert.equal(usersRes.page, 1);
  assert.equal(usersRes.pageSize, 20);
  assert.ok(usersRes.rows.length >= 2);

  const scoresRes = await queryAdminScores({ page: "abc", pageSize: "-5" });
  assert.equal(scoresRes.page, 1);
  assert.equal(scoresRes.pageSize, 20);
});

test("Fix #8: /api/audio rejects query-string ?token= and requires Authorization header", async () => {
  const res = await fetch(`${baseUrl}/api/audio/1?token=${encodeURIComponent(adminToken)}`);
  assert.equal(res.status, 401);
});

test("Fix #10: student upload rejects invalid extension at multer fileFilter boundary with 415", async () => {
  const form = new FormData();
  form.append("file", new Blob([Buffer.from("fake-mp4")], { type: "video/mp4" }), "bad.mp4");
  const res = await fetch(`${baseUrl}/api/student/submission`, {
    method: "POST",
    headers: { Authorization: `Bearer ${studentToken}` },
    body: form
  });
  assert.equal(res.status, 415);
});

test("Fix #6 & #8 & #13: audio ticket supports 206 Range streaming, /api returns JSON 404, corrupt Excel returns 400", async () => {
  const fs = require("fs");
  const path = require("path");
  const { UPLOAD_ROOT } = require("../services/submissionService");

  // /api (no trailing slash) returns JSON 404
  const api404 = await fetch(`${baseUrl}/api`);
  assert.equal(api404.status, 404);
  const api404Body = await api404.json();
  assert.equal(api404Body.message, "接口不存在");

  // Corrupt Excel returns 400 (not 500)
  const badExcel = new FormData();
  badExcel.append("file", new Blob([Buffer.from("not-an-excel")], { type: "application/octet-stream" }), "bad.txt");
  const badRes = await fetch(`${baseUrl}/api/admin/import/students`, {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: badExcel
  });
  assert.equal(badRes.status, 400);

  // Scoped audio ticket -> 206 Range streaming
  const [s1] = await db.query("SELECT id FROM story_users WHERE username = 's1'");
  const rel = "1/3-1/range_ticket_test.mp3";
  const abs = path.join(UPLOAD_ROOT, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, Buffer.from("0123456789ABCDEF"));
  try {
    const ins = await db.query(
      `INSERT INTO story_submissions (student_id, school_id, grade, class_no, original_filename, stored_path, file_size, status)
       VALUES (?, 1, 3, 1, 'r.mp3', ?, 16, 'completed')`,
      [s1.id, rel]
    );
    const ticketRes = await fetch(`${baseUrl}/api/audio/${ins.insertId}/ticket`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(ticketRes.status, 200);
    const { ticket } = await ticketRes.json();
    assert.ok(ticket);

    const rangeRes = await fetch(`${baseUrl}/api/audio/${ins.insertId}?ticket=${encodeURIComponent(ticket)}`, {
      headers: { Range: "bytes=0-3" }
    });
    assert.equal(rangeRes.status, 206);
    assert.equal(await rangeRes.text(), "0123");
  } finally {
    if (fs.existsSync(abs)) fs.unlinkSync(abs);
  }
});
