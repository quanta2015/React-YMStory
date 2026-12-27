"use strict";

const fs = require("fs");
const express = require("express");
const db = require("../config/db");
const { requireAuth, signAudioTicket, verifyAudioTicket } = require("../middleware/auth");
const { getAuthorizedAudioFile } = require("../services/submissionService");

const router = express.Router();

// Issue a short-lived (5 min) single-submission audio streaming ticket (avoids putting 12h JWT in URL)
router.post("/:submissionId/ticket", requireAuth, async (req, res, next) => {
  try {
    const submissionId = Number(req.params.submissionId);
    if (!Number.isInteger(submissionId) || submissionId <= 0) {
      return res.status(400).json({ message: "无效的记录编号" });
    }
    await getAuthorizedAudioFile(submissionId, req.user);
    const ticket = signAudioTicket(submissionId, req.user.id);
    return res.json({ ticket });
  } catch (err) {
    return next(err);
  }
});

// Authenticate via either Authorization: Bearer <jwt> OR short-lived ?ticket=<audio-ticket>
async function requireAudioAuth(req, res, next) {
  const authHeader = req.headers.authorization || "";
  if (authHeader.startsWith("Bearer ")) {
    return requireAuth(req, res, next);
  }
  const ticket = req.query && typeof req.query.ticket === "string" ? req.query.ticket.trim() : "";
  if (!ticket) {
    return res.status(401).json({ message: "未登录或缺少音频访问凭证" });
  }
  try {
    const submissionId = Number(req.params.submissionId);
    const payload = verifyAudioTicket(ticket, submissionId);
    const rows = await db.query(
      `SELECT id, school_id, school_name, real_name, username, role, status
       FROM story_users WHERE id = ? LIMIT 1`,
      [payload.uid]
    );
    if (!rows.length || Number(rows[0].status) !== 0) {
      return res.status(403).json({ message: "账号不可用" });
    }
    req.user = rows[0];
    return next();
  } catch {
    return res.status(401).json({ message: "音频试听凭证无效或已过期，请重新打开" });
  }
}

router.get("/:submissionId", requireAudioAuth, async (req, res, next) => {
  try {
    const submissionId = Number(req.params.submissionId);
    if (!Number.isInteger(submissionId) || submissionId <= 0) {
      return res.status(400).json({ message: "无效的记录编号" });
    }
    const { absolutePath, mimeType } = await getAuthorizedAudioFile(submissionId, req.user);
    const stat = await fs.promises.stat(absolutePath);
    const total = stat.size;
    const range = req.headers.range;

    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Content-Type", mimeType);

    if (range) {
      const match = range.match(/bytes=(\d*)-(\d*)/);
      if (!match || (!match[1] && !match[2])) {
        res.setHeader("Content-Range", `bytes */${total}`);
        return res.status(416).end();
      }
      let start = match[1] ? parseInt(match[1], 10) : Math.max(0, total - parseInt(match[2], 10));
      let end = match[1] && match[2] ? Math.min(total - 1, parseInt(match[2], 10)) : total - 1;
      if (start >= total || start > end) {
        res.setHeader("Content-Range", `bytes */${total}`);
        return res.status(416).end();
      }
      res.status(206);
      res.setHeader("Content-Range", `bytes ${start}-${end}/${total}`);
      res.setHeader("Content-Length", end - start + 1);
      const stream = fs.createReadStream(absolutePath, { start, end });
      stream.on("error", (err) => next(err));
      return stream.pipe(res);
    }

    res.setHeader("Content-Length", total);
    const stream = fs.createReadStream(absolutePath);
    stream.on("error", (err) => next(err));
    return stream.pipe(res);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
