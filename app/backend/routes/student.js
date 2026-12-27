"use strict";

const fs = require("fs");
const path = require("path");
const express = require("express");
const multer = require("multer");
const { requireAuth, requireRole } = require("../middleware/auth");
const {
  UPLOAD_ROOT,
  MAX_AUDIO_BYTES,
  ALLOWED_AUDIO_EXTS,
  getStudentSubmissionWithRank,
  createStudentSubmission
} = require("../services/submissionService");

const router = express.Router();
const tmpDir = path.join(UPLOAD_ROOT, "tmp");
fs.mkdirSync(tmpDir, { recursive: true });

const audioUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(tmpDir, { recursive: true });
      cb(null, tmpDir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || "").toLowerCase().replace(/[^a-z0-9.]/g, "");
      cb(null, `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`);
    }
  }),
  limits: { fileSize: MAX_AUDIO_BYTES },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (!ALLOWED_AUDIO_EXTS.has(ext)) {
      const err = new Error("仅支持 MP3、WAV、M4A 格式音频");
      err.statusCode = 415;
      return cb(err);
    }
    return cb(null, true);
  }
});

router.use(requireAuth, requireRole("student"));

router.get("/submission", async (req, res, next) => {
  try {
    const data = await getStudentSubmissionWithRank(req.user);
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

router.post("/submission", audioUpload.single("file"), async (req, res, next) => {
  try {
    const submission = await createStudentSubmission(req.user, req.file, req.body && req.body.work_title);
    return res.status(201).json({
      message: "文件上传完成，系统正在评分",
      submission: {
        id: submission.id,
        original_filename: submission.original_filename,
        work_title: submission.work_title,
        file_size: submission.file_size,
        status: submission.status,
        submitted_at: submission.submitted_at
      }
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
