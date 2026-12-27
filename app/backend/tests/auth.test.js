"use strict";

const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { db, setupTestDb, resetTestDb, teardownTestDb } = require("./helpers/testDb");
const { hashPassword } = require("../utils/password");
const { resetAllLocks } = require("../middleware/loginRateLimit");
const { requireAuth, requireRole } = require("../middleware/auth");
const authRouter = require("../routes/auth");

let server;
let baseUrl;

before(async () => {
  await setupTestDb();
  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRouter);
  app.get("/api/admin-only", requireAuth, requireRole("admin"), (req, res) => {
    res.json({ ok: true, role: req.user.role });
  });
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
  resetAllLocks();
  const adminHash = await hashPassword("Admin@123456");
  const studentHash = await hashPassword("123456");
  const teacherHash = await hashPassword("123456");
  await db.query(
    `INSERT INTO story_users (school_id, school_name, real_name, username, password_hash, role, status)
     VALUES (1, '默认学校', '管理员', 'admin', ?, 'admin', 0),
            (1, '默认学校', '张老师', 't001', ?, 'teacher', 0),
            (1, '默认学校', '小明', 's001', ?, 'student', 0)`,
    [adminHash, teacherHash, studentHash]
  );
});

async function postJson(pathname, body, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${pathname}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body)
  });
  const data = await res.json();
  return { status: res.status, data };
}

test("login succeeds without leaking password_hash and enforces role checks", async () => {
  const loginRes = await postJson("/api/auth/login", { username: "admin", password: "Admin@123456" });
  assert.equal(loginRes.status, 200);
  assert.ok(loginRes.data.token);
  assert.equal(loginRes.data.user.username, "admin");
  assert.equal(loginRes.data.user.password_hash, undefined);

  const adminOk = await fetch(`${baseUrl}/api/admin-only`, {
    headers: { Authorization: `Bearer ${loginRes.data.token}` }
  });
  assert.equal(adminOk.status, 200);

  const studentLogin = await postJson("/api/auth/login", { username: "s001", password: "123456" });
  const studentBlocked = await fetch(`${baseUrl}/api/admin-only`, {
    headers: { Authorization: `Bearer ${studentLogin.data.token}` }
  });
  assert.equal(studentBlocked.status, 403);
});

test("anti-enumeration returns identical 401 and locks account after 5 failures", async () => {
  const badUser = await postJson("/api/auth/login", { username: "nobody", password: "123" });
  const badPass = await postJson("/api/auth/login", { username: "s001", password: "wrong" });
  assert.equal(badUser.status, 401);
  assert.equal(badPass.status, 401);
  assert.equal(badUser.data.message, "用户名或密码错误");
  assert.equal(badPass.data.message, "用户名或密码错误");

  for (let i = 0; i < 4; i += 1) {
    const r = await postJson("/api/auth/login", { username: "s001", password: "wrong" });
    assert.equal(r.status, 401);
  }
  const locked = await postJson("/api/auth/login", { username: "s001", password: "123456" });
  assert.equal(locked.status, 429);
});

test("disabled user is blocked from login and existing token is revoked", async () => {
  const loginRes = await postJson("/api/auth/login", { username: "t001", password: "123456" });
  assert.equal(loginRes.status, 200);

  await db.query("UPDATE story_users SET status = 1 WHERE username = 't001'");

  const meRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${loginRes.data.token}` }
  });
  assert.equal(meRes.status, 403);

  const loginAgain = await postJson("/api/auth/login", { username: "t001", password: "123456" });
  assert.equal(loginAgain.status, 403);
});

test("change-password works for teacher/admin and blocks students", async () => {
  const teacherLogin = await postJson("/api/auth/login", { username: "t001", password: "123456" });
  const badOld = await postJson("/api/auth/change-password", { oldPassword: "wrong", newPassword: "newpassword1" }, teacherLogin.data.token);
  assert.equal(badOld.status, 400);

  const ok = await postJson("/api/auth/change-password", { oldPassword: "123456", newPassword: "newpassword1" }, teacherLogin.data.token);
  assert.equal(ok.status, 200);

  const loginNew = await postJson("/api/auth/login", { username: "t001", password: "newpassword1" });
  assert.equal(loginNew.status, 200);

  const studentLogin = await postJson("/api/auth/login", { username: "s001", password: "123456" });
  const studentChange = await postJson("/api/auth/change-password", { oldPassword: "123456", newPassword: "newpassword1" }, studentLogin.data.token);
  assert.equal(studentChange.status, 403);
});
