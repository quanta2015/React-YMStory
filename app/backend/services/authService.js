"use strict";

const db = require("../config/db");
const { hashPassword, verifyPassword } = require("../utils/password");
const { signToken } = require("../middleware/auth");
const { checkLoginLock, recordLoginFailure, clearLoginFailures } = require("../middleware/loginRateLimit");

function sanitizeUser(row) {
  let classes = row.classes;
  if (typeof classes === "string") {
    try {
      classes = JSON.parse(classes);
    } catch {
      classes = [];
    }
  }
  return {
    id: row.id,
    school_id: row.school_id,
    school_name: row.school_name,
    real_name: row.real_name,
    username: row.username,
    sex: row.sex,
    role: row.role,
    grade: row.grade,
    class_no: row.class_no,
    classes: Array.isArray(classes) ? classes : []
  };
}

function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

async function login({ username, password }) {
  const cleanUser = String(username || "").trim();
  const cleanPass = String(password || "");
  if (!cleanUser || !cleanPass) {
    throw httpError(400, "请输入用户名和密码");
  }

  const lock = checkLoginLock(cleanUser);
  if (lock.locked) {
    throw httpError(429, `密码错误次数过多，请 ${lock.retryAfterSec} 秒后再试`);
  }

  const rows = await db.query(
    `SELECT id, school_id, school_name, real_name, username, password_hash, sex, role, grade, class_no, classes, status
     FROM story_users WHERE username = ? LIMIT 1`,
    [cleanUser]
  );

  if (!rows.length) {
    recordLoginFailure(cleanUser);
    throw httpError(401, "用户名或密码错误");
  }

  const user = rows[0];
  if (Number(user.status) !== 0) {
    throw httpError(403, "账号已被禁用，请联系管理员");
  }

  const ok = await verifyPassword(cleanPass, user.password_hash);
  if (!ok) {
    recordLoginFailure(cleanUser);
    throw httpError(401, "用户名或密码错误");
  }

  clearLoginFailures(cleanUser);
  const safeUser = sanitizeUser(user);
  const token = signToken(safeUser);
  return { token, user: safeUser };
}

async function changePassword(userId, { oldPassword, newPassword }) {
  const oldPass = String(oldPassword || "");
  const newPass = String(newPassword || "");
  if (!oldPass || !newPass) {
    throw httpError(400, "请输入原密码和新密码");
  }
  if (newPass.length < 6) {
    throw httpError(400, "新密码长度不能少于 6 位");
  }

  const rows = await db.query(
    "SELECT id, password_hash FROM story_users WHERE id = ? LIMIT 1",
    [userId]
  );
  if (!rows.length) {
    throw httpError(404, "账号不存在");
  }

  const valid = await verifyPassword(oldPass, rows[0].password_hash);
  if (!valid) {
    throw httpError(400, "原密码不正确");
  }

  const nextHash = await hashPassword(newPass);
  await db.query("UPDATE story_users SET password_hash = ? WHERE id = ?", [nextHash, userId]);
  return { ok: true };
}

module.exports = {
  sanitizeUser,
  login,
  changePassword
};
