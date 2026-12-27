"use strict";

const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { db, setupTestDb, resetTestDb, teardownTestDb } = require("./helpers/testDb");
const { buildWorkbookBuffer, readWorkbookRows } = require("../utils/excelUtil");
const { hashPassword } = require("../utils/password");
const { importStudentsExcel, importTeachersExcel } = require("../services/importService");
const { signToken } = require("../middleware/auth");
const teacherRouter = require("../routes/teacher");

let server;
let baseUrl;
let teacher1Token;
let class1Id;
let class2Id;

before(async () => {
  await setupTestDb();
  const app = express();
  app.use(express.json());
  app.use("/api/teacher", teacherRouter);
  app.use((err, req, res, _next) => {
    res.status(err.statusCode || 500).json({ message: err.message || "服务器内部错误" });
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
      ["3", "1", "张三", "s1"],
      ["3", "1", "李四", "s2"],
      ["3", "1", "王五", "s3"],
      ["3", "1", "禁用生", "s_dis"],
      ["3", "2", "二班小明", "s4"]
    ])
  );
  await importTeachersExcel(
    buildWorkbookBuffer("教师", ["姓名", "用户名", "管理班级"], [
      ["一班张老师", "t1", "3-1"],
      ["二班李老师", "t2", "3-2"]
    ])
  );

  await db.query("UPDATE story_users SET status = 1 WHERE username = 's_dis'");

  const users = await db.query("SELECT * FROM story_users");
  const byName = Object.fromEntries(users.map((u) => [u.username, u]));
  teacher1Token = signToken(byName.t1);

  const classes = await db.query("SELECT id, class_key FROM story_classes");
  class1Id = classes.find((c) => c.class_key === "3-1").id;
  class2Id = classes.find((c) => c.class_key === "3-2").id;

  await db.query(
    `INSERT INTO story_submissions (student_id, school_id, grade, class_no, original_filename, work_title, stored_path, file_size, status, total_score, fyjzd, fylld, yydc, transcript, scored_at)
     VALUES (?, 1, 3, 1, 's1.mp3', '小猫钓鱼', '1/3-1/s1.mp3', 100, 'completed', 92.00, 46.00, 27.60, 18.40, '小猫钓鱼', NOW()),
            (?, 1, 3, 1, 's2.mp3', '小兔乖乖', '1/3-1/s2.mp3', 100, 'completed', 92.00, 46.00, 27.60, 18.40, '小兔乖乖', NOW()),
            (?, 1, 3, 1, 'dis.mp3', '高分禁用', '1/3-1/dis.mp3', 100, 'completed', 99.00, 50.00, 30.00, 19.00, '高分禁用', NOW()),
            (?, 1, 3, 2, 's4.mp3', '乌鸦喝水', '1/3-2/s4.mp3', 100, 'completed', 85.00, 42.00, 26.00, 17.00, '乌鸦喝水', NOW())`,
    [byName.s1.id, byName.s2.id, byName.s_dis.id, byName.s4.id]
  );
});

test("teacher sees only own class active students with 1-2-2-4 ranks and exports valid Excel", async () => {
  const res = await fetch(`${baseUrl}/api/teacher/scores`, {
    headers: { Authorization: `Bearer ${teacher1Token}` }
  });
  assert.equal(res.status, 200);
  const data = await res.json();

  assert.equal(data.classInfo.class_key, "3-1");
  assert.equal(data.summary.totalStudents, 3);
  assert.equal(data.summary.scoredCount, 2);
  assert.equal(data.summary.unsubmittedCount, 1);
  assert.equal(data.summary.maxScore, 92);
  assert.equal(data.rows.length, 3);
  assert.equal(data.rows.some((r) => r.username === "s_dis"), false);
  assert.equal(data.rows.some((r) => r.username === "s4"), false);
  assert.deepEqual(
    data.rows.map((r) => [r.username, r.work_title, r.class_rank]),
    [["s1", "小猫钓鱼", 1], ["s2", "小兔乖乖", 1], ["s3", null, null]]
  );

  // Export Excel
  const expRes = await fetch(`${baseUrl}/api/teacher/scores/export?classId=${class1Id}`, {
    headers: { Authorization: `Bearer ${teacher1Token}` }
  });
  assert.equal(expRes.status, 200);
  const buf = Buffer.from(await expRes.arrayBuffer());
  const sheetRows = readWorkbookRows(buf);
  assert.equal(sheetRows.length, 4); // header + 3 active students
  assert.equal(sheetRows[0].includes("作品名称"), true);
  assert.equal(sheetRows[1].includes("小猫钓鱼"), true);
});

test("teacher can reset own class submissions (completed/failed) and is blocked on other class or scoring", async () => {
  const [s1] = await db.query("SELECT id FROM story_users WHERE username = 's1'");
  const [s2] = await db.query("SELECT id FROM story_users WHERE username = 's2'");
  const [s4] = await db.query("SELECT id FROM story_users WHERE username = 's4'");
  const [sub1] = await db.query("SELECT id FROM story_submissions WHERE student_id = ?", [s1.id]);
  const [sub2] = await db.query("SELECT id FROM story_submissions WHERE student_id = ?", [s2.id]);
  const [sub4] = await db.query("SELECT id FROM story_submissions WHERE student_id = ?", [s4.id]);

  // Cross-class reset is forbidden (403)
  const r403 = await fetch(`${baseUrl}/api/teacher/submissions/${sub4.id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${teacher1Token}` }
  });
  assert.equal(r403.status, 403);

  // Scoring submission cannot be reset (409)
  await db.query("UPDATE story_submissions SET status = 'scoring' WHERE id = ?", [sub2.id]);
  const r409 = await fetch(`${baseUrl}/api/teacher/submissions/${sub2.id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${teacher1Token}` }
  });
  assert.equal(r409.status, 409);

  // Completed own-class submission can be reset (200)
  const r200Completed = await fetch(`${baseUrl}/api/teacher/submissions/${sub1.id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${teacher1Token}` }
  });
  assert.equal(r200Completed.status, 200);
  const remain1 = await db.query("SELECT id FROM story_submissions WHERE id = ?", [sub1.id]);
  assert.equal(remain1.length, 0);

  // Failed own-class submission can be reset (200)
  await db.query("UPDATE story_submissions SET status = 'failed', error_message = '故事内容太短' WHERE id = ?", [sub2.id]);
  const r200Failed = await fetch(`${baseUrl}/api/teacher/submissions/${sub2.id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${teacher1Token}` }
  });
  assert.equal(r200Failed.status, 200);
  const remain2 = await db.query("SELECT id FROM story_submissions WHERE id = ?", [sub2.id]);
  assert.equal(remain2.length, 0);
});

test("teacher requesting another class receives 403 on scores and export", async () => {
  const r1 = await fetch(`${baseUrl}/api/teacher/scores?classId=${class2Id}`, {
    headers: { Authorization: `Bearer ${teacher1Token}` }
  });
  assert.equal(r1.status, 403);

  const r2 = await fetch(`${baseUrl}/api/teacher/scores/export?classId=${class2Id}`, {
    headers: { Authorization: `Bearer ${teacher1Token}` }
  });
  assert.equal(r2.status, 403);
});

test("admin filters scores by class, student, teacher, score range, time range and exports filtered Excel", async () => {
  const { queryAdminScores, exportAdminScores } = require("../services/adminService");
  const [t1] = await db.query("SELECT id FROM story_users WHERE username = 't1'");
  const [t2] = await db.query("SELECT id FROM story_users WHERE username = 't2'");

  // Filter by teacher t2 -> only s4 (85.00)
  const byTeacher = await queryAdminScores({ teacherId: t2.id });
  assert.equal(byTeacher.total, 1);
  assert.equal(byTeacher.rows[0].username, "s4");
  assert.equal(byTeacher.rows[0].class_rank, 1);
  assert.match(byTeacher.rows[0].teacher_names, /二班李老师/);

  // Filter by score range 90..95 -> s1 and s2 (disabled s_dis with 99 excluded)
  const byScore = await queryAdminScores({ minScore: 90, maxScore: 95 });
  assert.equal(byScore.total, 2);
  assert.deepEqual(byScore.rows.map((r) => r.username).sort(), ["s1", "s2"]);

  // Filter by student fuzzy search
  const byStudent = await queryAdminScores({ student: "王五" });
  assert.equal(byStudent.total, 1);
  assert.equal(byStudent.rows[0].status, "not_submitted");

  // Filter by teacher t1 + status completed + export
  const exp = await exportAdminScores({ teacherId: t1.id, status: "completed" });
  const rows = readWorkbookRows(exp.buffer);
  assert.equal(rows.length, 3); // header + s1 + s2
});

test("admin batchRescore resets completed/failed rows to pending and skips scoring rows", async () => {
  const { batchRescoreSubmissions, resetStudentSubmission } = require("../services/adminService");
  const [s1] = await db.query("SELECT id FROM story_users WHERE username = 's1'");
  const [s2] = await db.query("SELECT id FROM story_users WHERE username = 's2'");
  const [s4] = await db.query("SELECT id FROM story_users WHERE username = 's4'");

  const [sub1] = await db.query("SELECT id FROM story_submissions WHERE student_id = ?", [s1.id]);
  const [sub2] = await db.query("SELECT id FROM story_submissions WHERE student_id = ?", [s2.id]);
  const [sub4] = await db.query("SELECT id FROM story_submissions WHERE student_id = ?", [s4.id]);

  await db.query("UPDATE story_submissions SET status = 'failed', error_message = 'err' WHERE id = ?", [sub2.id]);
  await db.query("UPDATE story_submissions SET status = 'scoring' WHERE id = ?", [sub4.id]);

  const res = await batchRescoreSubmissions([sub1.id, sub2.id, sub4.id]);
  assert.equal(res.queuedCount, 2);
  assert.deepEqual(res.skippedScoringIds, [sub4.id]);

  const [r1] = await db.query("SELECT status, scored_at FROM story_submissions WHERE id = ?", [sub1.id]);
  const [r2] = await db.query("SELECT status, error_message FROM story_submissions WHERE id = ?", [sub2.id]);
  const [r4] = await db.query("SELECT status FROM story_submissions WHERE id = ?", [sub4.id]);
  assert.equal(r1.status, "pending");
  assert.equal(r1.scored_at, null);
  assert.equal(r2.status, "pending");
  assert.equal(r2.error_message, null);
  assert.equal(r4.status, "scoring");

  // Resetting a scoring submission is blocked (409), resetting pending/completed deletes row
  await assert.rejects(() => resetStudentSubmission(sub4.id), (err) => err.statusCode === 409);
  await resetStudentSubmission(sub1.id);
  const afterReset = await db.query("SELECT id FROM story_submissions WHERE id = ?", [sub1.id]);
  assert.equal(afterReset.length, 0);
});
