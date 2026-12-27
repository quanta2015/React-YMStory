"use strict";

const fs = require("fs");
const path = require("path");
const db = require("../config/db");
const { addCompetitionRank } = require("../utils/rankingUtil");
const { formatClassKey, classKeyToLabel } = require("../utils/classUtil");

const UPLOAD_ROOT = path.resolve(__dirname, "../uploads");
const MAX_AUDIO_BYTES = 30_000_000;
const MAX_WORK_TITLE_LENGTH = 100;
const ALLOWED_AUDIO_EXTS = new Set([".mp3", ".wav", ".m4a"]);

function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

async function safeUnlink(filePath) {
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch {
    // Ignore missing file
  }
}

async function moveFile(src, dest) {
  await fs.promises.mkdir(path.dirname(dest), { recursive: true });
  try {
    await fs.promises.rename(src, dest);
  } catch (err) {
    if (err.code === "EXDEV") {
      await fs.promises.copyFile(src, dest);
      await fs.promises.unlink(src);
    } else {
      throw err;
    }
  }
}

function decodeFilename(raw) {
  const name = String(raw || "audio.mp3");
  try {
    // Multer latin1 filename workaround for UTF-8 Chinese filenames
    const decoded = Buffer.from(name, "latin1").toString("utf8");
    if (decoded && !decoded.includes("\ufffd")) return decoded;
  } catch {
    // Fallback
  }
  return name;
}

// Only show known recording issues. Internal service and database errors stay private.
function studentRecordingIssue(reason) {
  const text = String(reason || "");
  if (text.startsWith("故事内容太短")) return "识别到的故事内容不足，请准备至少 30 个汉字、5 秒有效语音的完整录音。";
  if (text.startsWith("录音内容重复过多")) return "录音中重复的内容过多，请完整讲述故事，避免反复试音或循环播放。";
  if (text.startsWith("未检测到可评测的中文语音")) return "未识别到清晰的中文讲述，请检查麦克风和录音音量。";
  if (/^(文件损坏|音频解码失败|需要有效音频)/.test(text)) return "录音无法正常读取，请检查音频文件能否完整播放。";
  return null;
}

async function getStudentSubmissionWithRank(studentUser) {
  const classKey = formatClassKey(studentUser.grade, studentUser.class_no);
  const className = classKeyToLabel(classKey);

  const rows = await db.query(
    `SELECT id, student_id, school_id, grade, class_no, original_filename, work_title, file_size,
            status, total_score, fyjzd, fylld, yydc, pron_accuracy, pron_fluency,
            suggested_score, error_message, submitted_at, scored_at
     FROM story_submissions
     WHERE student_id = ? LIMIT 1`,
    [studentUser.id]
  );

  if (!rows.length) {
    return {
      status: "not_submitted",
      class_key: classKey,
      class_name: className,
      submission: null,
      class_rank: null,
      scored_count: 0,
      class_total_count: 0
    };
  }

  const sub = rows[0];
  const formattedSub = {
    id: sub.id,
    original_filename: sub.original_filename,
    work_title: sub.work_title || null,
    file_size: sub.file_size,
    status: sub.status,
    recording_issue: sub.status === "failed" ? studentRecordingIssue(sub.error_message) : null,
    total_score: sub.total_score !== null ? Number(sub.total_score) : null,
    fyjzd: sub.fyjzd !== null ? Number(sub.fyjzd) : null,
    fylld: sub.fylld !== null ? Number(sub.fylld) : null,
    yydc: sub.yydc !== null ? Number(sub.yydc) : null,
    submitted_at: sub.submitted_at,
    scored_at: sub.scored_at
  };

  if (sub.status !== "completed") {
    return {
      status: sub.status,
      class_key: classKey,
      class_name: className,
      submission: formattedSub,
      class_rank: null,
      scored_count: 0,
      class_total_count: 0
    };
  }

  const peers = await db.query(
    `SELECT u.id, u.username, COALESCE(s.status, 'not_submitted') AS status, s.total_score
     FROM story_users u
     LEFT JOIN story_submissions s ON s.student_id = u.id
     WHERE u.role = 'student' AND u.status = 0
       AND u.school_id = ? AND u.grade = ? AND u.class_no = ?`,
    [studentUser.school_id, studentUser.grade, studentUser.class_no]
  );

  const ranked = addCompetitionRank(peers);
  const mine = ranked.find((r) => Number(r.id) === Number(studentUser.id));
  const scoredCount = ranked.filter((r) => r.class_rank !== null).length;

  return {
    status: "completed",
    class_key: classKey,
    class_name: className,
    submission: formattedSub,
    class_rank: mine ? mine.class_rank : null,
    scored_count: scoredCount,
    class_total_count: peers.length
  };
}

async function createStudentSubmission(studentUser, file, rawWorkTitle) {
  const workTitle = String(rawWorkTitle ?? "").trim();
  if (!workTitle) {
    await safeUnlink(file && file.path);
    throw httpError(400, "请输入作品名称");
  }
  if (workTitle.length > MAX_WORK_TITLE_LENGTH) {
    await safeUnlink(file && file.path);
    throw httpError(400, `作品名称不能超过 ${MAX_WORK_TITLE_LENGTH} 个字`);
  }
  if (!file) {
    throw httpError(400, "请选择要上传的音频文件");
  }

  const originalName = decodeFilename(file.originalname);
  const ext = path.extname(originalName).toLowerCase();

  if (!ALLOWED_AUDIO_EXTS.has(ext)) {
    await safeUnlink(file.path);
    throw httpError(415, "仅支持 MP3、WAV、M4A 格式音频");
  }
  if (!file.size || file.size <= 0) {
    await safeUnlink(file.path);
    throw httpError(422, "音频文件为空，请重新选择");
  }
  if (file.size > MAX_AUDIO_BYTES) {
    await safeUnlink(file.path);
    throw httpError(413, "单个音频文件不能超过 30 MB");
  }

  const classKey = formatClassKey(studentUser.grade, studentUser.class_no);
  const uniqueName = `${studentUser.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`;
  const relativePath = path.join(String(studentUser.school_id), classKey, uniqueName);
  const absolutePath = path.join(UPLOAD_ROOT, relativePath);

  await moveFile(file.path, absolutePath);

  let insertId;
  try {
    const result = await db.query(
      `INSERT INTO story_submissions
         (student_id, school_id, grade, class_no, original_filename, work_title, stored_path, mime_type, file_size, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
      [
        studentUser.id,
        studentUser.school_id,
        studentUser.grade,
        studentUser.class_no,
        originalName.slice(0, 255),
        workTitle,
        relativePath,
        file.mimetype || null,
        file.size
      ]
    );
    insertId = result.insertId;
  } catch (err) {
    await safeUnlink(absolutePath);
    if (err.code === "ER_DUP_ENTRY") {
      throw httpError(409, "您已提交过作品，每人仅限提交一次");
    }
    throw err;
  }

  const [created] = await db.query("SELECT * FROM story_submissions WHERE id = ? LIMIT 1", [insertId]);
  return created;
}

async function getAuthorizedAudioFile(submissionId, actorUser) {
  if (!actorUser || actorUser.role === "student") {
    throw httpError(403, "无权限访问音频文件");
  }

  const rows = await db.query(
    `SELECT s.id, s.school_id, s.grade, s.class_no, s.original_filename, s.stored_path, s.mime_type
     FROM story_submissions s
     WHERE s.id = ? LIMIT 1`,
    [submissionId]
  );
  if (!rows.length) {
    throw httpError(404, "音频记录不存在");
  }
  const sub = rows[0];

  if (actorUser.role === "teacher") {
    const allowed = await db.query(
      `SELECT 1
       FROM story_teacher_classes tc
       JOIN story_classes c ON c.id = tc.class_id
       WHERE tc.teacher_id = ?
         AND c.school_id = ? AND c.grade = ? AND c.class_no = ?
       LIMIT 1`,
      [actorUser.id, sub.school_id, sub.grade, sub.class_no]
    );
    if (!allowed.length) {
      throw httpError(403, "无权限试听非本班学生音频");
    }
  } else if (actorUser.role !== "admin") {
    throw httpError(403, "无权限访问音频文件");
  }

  const absolutePath = path.resolve(UPLOAD_ROOT, sub.stored_path);
  if (!absolutePath.startsWith(UPLOAD_ROOT + path.sep) || !fs.existsSync(absolutePath)) {
    throw httpError(404, "音频文件在磁盘上不存在");
  }

  const ext = path.extname(absolutePath).toLowerCase();
  const mimeByExt = { ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4" };

  return {
    absolutePath,
    originalFilename: sub.original_filename,
    mimeType: mimeByExt[ext] || sub.mime_type || "application/octet-stream"
  };
}

module.exports = {
  UPLOAD_ROOT,
  MAX_AUDIO_BYTES,
  ALLOWED_AUDIO_EXTS,
  getStudentSubmissionWithRank,
  createStudentSubmission,
  getAuthorizedAudioFile
};
