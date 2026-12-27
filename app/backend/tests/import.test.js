"use strict";

const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { db, setupTestDb, resetTestDb, teardownTestDb } = require("./helpers/testDb");
const { buildWorkbookBuffer } = require("../utils/excelUtil");
const { verifyPassword } = require("../utils/password");
const {
  importStudentsExcel,
  importTeachersExcel,
  buildStudentTemplateBuffer,
  buildTeacherTemplateBuffer
} = require("../services/importService");

before(async () => {
  await setupTestDb();
});

after(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await resetTestDb();
});

test("student Excel import creates schools, classes, users with default password and avoids multi-school collision", async () => {
  const buf = buildWorkbookBuffer(
    "学生名单",
    ["学校名称", "年级", "班级", "姓名", "学号", "密码", "性别"],
    [
      ["", "三年级", "1班", "张三", "stu01", "", "男"],
      ["A小学", "3", "1", "李四", "stu02", "custom88", "女"],
      ["B小学", "3", "1", "王五", "stu03", "", "男"]
    ]
  );

  const report = await importStudentsExcel(buf);
  assert.equal(report.inserted, 3);
  assert.equal(report.updated, 0);
  assert.equal(report.failed, 0);
  assert.equal(report.generatedAccounts.length, 2);

  const schools = await db.query("SELECT id, name FROM story_schools ORDER BY id");
  assert.equal(schools.length, 3);

  const classes = await db.query("SELECT school_id, class_key, class_name FROM story_classes ORDER BY school_id");
  assert.equal(classes.length, 3);
  assert.deepEqual(classes.map((c) => c.class_key), ["3-1", "3-1", "3-1"]);

  const [stu01] = await db.query("SELECT password_hash FROM story_users WHERE username = 'stu01'");
  const [stu02] = await db.query("SELECT password_hash FROM story_users WHERE username = 'stu02'");
  assert.equal(await verifyPassword("123456", stu01.password_hash), true);
  assert.equal(await verifyPassword("custom88", stu02.password_hash), true);
});

test("teacher Excel import binds multiple classes, replaces bindings on re-import, and rejects cross-role conflict", async () => {
  const stuBuf = buildWorkbookBuffer("学生", ["年级", "班级", "姓名", "用户名"], [["3", "1", "张三", "u100"]]);
  await importStudentsExcel(stuBuf);

  const tBuf1 = buildWorkbookBuffer(
    "教师",
    ["姓名", "工号", "密码", "管理班级"],
    [
      ["王老师", "t100", "pass111", "3-1、三年级二班"],
      ["冲突老师", "u100", "pass222", "3-1"]
    ]
  );
  const r1 = await importTeachersExcel(tBuf1);
  assert.equal(r1.inserted, 1);
  assert.equal(r1.failed, 1);
  assert.match(r1.errors[0].reason, /角色冲突/);

  const [u100] = await db.query("SELECT role FROM story_users WHERE username = 'u100'");
  assert.equal(u100.role, "student");

  const [t100] = await db.query("SELECT id, classes, password_hash FROM story_users WHERE username = 't100'");
  const bindings1 = await db.query(
    `SELECT c.class_key FROM story_teacher_classes tc
     JOIN story_classes c ON c.id = tc.class_id
     WHERE tc.teacher_id = ? ORDER BY c.class_key`,
    [t100.id]
  );
  assert.deepEqual(bindings1.map((b) => b.class_key), ["3-1", "3-2"]);

  // Re-import with only 3-1 and blank password -> replaces bindings & keeps old password
  const tBuf2 = buildWorkbookBuffer("教师", ["姓名", "工号", "密码", "管理班级"], [["王老师改名", "t100", "", "3-1"]]);
  const r2 = await importTeachersExcel(tBuf2);
  assert.equal(r2.updated, 1);

  const [t100After] = await db.query("SELECT real_name, password_hash FROM story_users WHERE username = 't100'");
  assert.equal(t100After.real_name, "王老师改名");
  assert.equal(await verifyPassword("pass111", t100After.password_hash), true);

  const bindings2 = await db.query(
    `SELECT c.class_key FROM story_teacher_classes tc
     JOIN story_classes c ON c.id = tc.class_id
     WHERE tc.teacher_id = ?`,
    [t100.id]
  );
  assert.deepEqual(bindings2.map((b) => b.class_key), ["3-1"]);
});

test("re-importing a student into a new class syncs story_submissions class fields", async () => {
  const stuBuf1 = buildWorkbookBuffer("学生", ["年级", "班级", "姓名", "用户名"], [["3", "1", "小明", "stu_move"]]);
  await importStudentsExcel(stuBuf1);
  const [stu] = await db.query("SELECT id FROM story_users WHERE username = 'stu_move'");

  await db.query(
    `INSERT INTO story_submissions (student_id, school_id, grade, class_no, original_filename, stored_path, file_size, status)
     VALUES (?, 1, 3, 1, 'a.mp3', '1/3-1/a.mp3', 1024, 'completed')`,
    [stu.id]
  );

  const stuBuf2 = buildWorkbookBuffer("学生", ["年级", "班级", "姓名", "用户名"], [["3", "2", "小明", "stu_move"]]);
  const r2 = await importStudentsExcel(stuBuf2);
  assert.equal(r2.updated, 1);

  const [sub] = await db.query("SELECT grade, class_no FROM story_submissions WHERE student_id = ?", [stu.id]);
  assert.equal(sub.grade, 3);
  assert.equal(sub.class_no, 2);
});

test("template builders return non-empty xlsx buffers", () => {
  assert.ok(buildStudentTemplateBuffer().length > 100);
  assert.ok(buildTeacherTemplateBuffer().length > 100);
});
