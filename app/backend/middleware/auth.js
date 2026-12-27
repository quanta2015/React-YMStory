"use strict";

const jwt = require("jsonwebtoken");
const db = require("../config/db");

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "12h";

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || String(secret).trim().length < 8) {
    throw new Error("JWT_SECRET 环境变量未配置或长度不足 8 位，拒绝启动");
  }
  return secret;
}

function signToken(user) {
  return jwt.sign(
    {
      id: user.id,
      username: user.username,
      real_name: user.real_name,
      role: user.role,
      school_id: user.school_id
    },
    getJwtSecret(),
    { expiresIn: JWT_EXPIRES_IN }
  );
}

function extractToken(req, allowQueryToken = false) {
  const authHeader = req.headers.authorization || "";
  if (authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  if (allowQueryToken && req.query && typeof req.query.token === "string" && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return "";
}

function createAuthMiddleware({ allowQueryToken = false } = {}) {
  return async function requireAuthMiddleware(req, res, next) {
    try {
      const token = extractToken(req, allowQueryToken);
      if (!token) {
        return res.status(401).json({ message: "未登录或登录已过期" });
      }
      let payload;
      try {
        payload = jwt.verify(token, getJwtSecret());
      } catch {
        return res.status(401).json({ message: "登录凭证无效或已过期" });
      }

      const rows = await db.query(
        `SELECT id, school_id, school_name, real_name, username, sex, role, grade, class_no, classes, status
         FROM story_users WHERE id = ? LIMIT 1`,
        [payload.id]
      );
      if (!rows.length) {
        return res.status(401).json({ message: "账号不存在" });
      }
      const user = rows[0];
      if (Number(user.status) !== 0) {
        return res.status(403).json({ message: "账号已被禁用，请联系管理员" });
      }
      req.user = user;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

const requireAuth = createAuthMiddleware({ allowQueryToken: false });

function requireRole(...roles) {
  return function roleGuard(req, res, next) {
    if (!req.user) {
      return res.status(401).json({ message: "未登录" });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ message: "无权限访问该资源" });
    }
    return next();
  };
}

function signAudioTicket(submissionId, userId) {
  return jwt.sign(
    { purpose: "audio", sid: Number(submissionId), uid: Number(userId) },
    getJwtSecret(),
    { expiresIn: "5m" }
  );
}

function verifyAudioTicket(ticket, submissionId) {
  const payload = jwt.verify(ticket, getJwtSecret());
  if (!payload || payload.purpose !== "audio" || Number(payload.sid) !== Number(submissionId)) {
    throw new Error("Invalid audio ticket");
  }
  return payload;
}

module.exports = {
  getJwtSecret,
  signToken,
  signAudioTicket,
  verifyAudioTicket,
  requireAuth,
  requireRole
};
