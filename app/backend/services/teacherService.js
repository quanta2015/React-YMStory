"use strict";

const db = require("../config/db");
const { addCompetitionRank } = require("../utils/rankingUtil");
const { buildWorkbookBuffer } = require("../utils/excelUtil");
const { resetStudentSubmission } = require("./adminService");

const STATUS_LABELS = {
  not_submitted: "未提交",
  pending: "排队评分中",
  scoring: "系统评分中",
  completed: "已评分",
  failed: "评分失败"
};

function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function formatDateTime(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

async function listTeacherClasses(teacherId) {
  return db.query(
    `SELECT c.id, c.school_id, c.school_name, c.grade, c.class_no, c.class_key, c.class_name
     FROM story_teacher_classes tc
     JOIN story_classes c ON c.id = tc.class_id
     WHERE tc.teacher_id = ?
     ORDER BY c.school_id ASC, c.grade ASC, c.class_no ASC`,
    [teacherId]
  );
}

async function resolveTeacherClass(teacherId, requestedClassId) {
  const classes = await listTeacherClasses(teacherId);
  if (!classes.length) {
    throw httpError(403, "您尚未分配管理班级，请联系管理员");
  }
  if (requestedClassId !== undefined && requestedClassId !== null && String(requestedClassId).trim() !== "") {
    const targetId = Number(requestedClassId);
    const matched = classes.find((c) => Number(c.id) === targetId);
    if (!matched) {
      throw httpError(403, "无权限查看或导出非本班学生数据");
    }
    return { classInfo: matched, classes };
  }
  return { classInfo: classes[0], classes };
}

async function getTeacherClassScores(teacherId, requestedClassId) {
  const { classInfo, classes } = await resolveTeacherClass(teacherId, requestedClassId);

  const rawRows = await db.query(
    `SELECT
       u.id AS student_id,
       u.real_name,
       u.username,
       u.sex,
       u.grade,
       u.class_no,
       s.id AS submission_id,
       COALESCE(s.status, 'not_submitted') AS status,
       s.original_filename,
       s.work_title,
       s.total_score,
       s.fyjzd,
       s.fylld,
       s.yydc,
       s.pron_accuracy,
       s.pron_fluency,
       s.suggested_score,
       s.transcript,
       s.error_message,
       s.submitted_at,
       s.scored_at
     FROM story_users u
     LEFT JOIN story_submissions s ON s.student_id = u.id
     WHERE u.role = 'student'
       AND u.status = 0
       AND u.school_id = ?
       AND u.grade = ?
       AND u.class_no = ?
     ORDER BY u.username ASC`,
    [classInfo.school_id, classInfo.grade, classInfo.class_no]
  );

  const normalized = rawRows.map((r) => ({
    ...r,
    total_score: r.total_score !== null ? Number(r.total_score) : null,
    fyjzd: r.fyjzd !== null ? Number(r.fyjzd) : null,
    fylld: r.fylld !== null ? Number(r.fylld) : null,
    yydc: r.yydc !== null ? Number(r.yydc) : null
  }));

  const rows = addCompetitionRank(normalized);

  const scoredRows = rows.filter((r) => r.status === "completed" && r.total_score !== null);
  const submittedRows = rows.filter((r) => r.status !== "not_submitted");
  const scores = scoredRows.map((r) => r.total_score);
  const avgScore = scores.length
    ? Number((scores.reduce((acc, v) => acc + v, 0) / scores.length).toFixed(2))
    : null;
  const maxScore = scores.length ? Math.max(...scores) : null;

  return {
    classes,
    classInfo,
    summary: {
      totalStudents: rows.length,
      submittedCount: submittedRows.length,
      scoredCount: scoredRows.length,
      unsubmittedCount: rows.length - submittedRows.length,
      avgScore,
      maxScore
    },
    rows
  };
}

async function exportTeacherClassScores(teacherId, requestedClassId) {
  const { classInfo, rows } = await getTeacherClassScores(teacherId, requestedClassId);
  const headers = [
    "班级排名",
    "姓名",
    "用户名",
    "性别",
    "作品名称",
    "状态",
    "总分",
    "发音准确度",
    "流利度",
    "综合表达",
    "提交时间",
    "评分时间"
  ];

  const dataRows = rows.map((r) => [
    r.class_rank !== null ? r.class_rank : "-",
    r.real_name,
    r.username,
    r.sex || "",
    r.work_title || "",
    STATUS_LABELS[r.status] || r.status,
    r.total_score !== null ? r.total_score : "",
    r.fyjzd !== null ? r.fyjzd : "",
    r.fylld !== null ? r.fylld : "",
    r.yydc !== null ? r.yydc : "",
    formatDateTime(r.submitted_at),
    formatDateTime(r.scored_at)
  ]);

  const buffer = buildWorkbookBuffer(`${classInfo.class_name}成绩`, headers, dataRows);
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const filename = `${classInfo.school_name}_${classInfo.class_name}_故事评分排名_${stamp}.xlsx`;
  return { filename, buffer };
}

async function resetTeacherStudentSubmission(teacherId, submissionId) {
  const id = Number(submissionId);
  if (!Number.isInteger(id) || id <= 0) {
    throw httpError(400, "无效的记录编号");
  }

  const rows = await db.query(
    "SELECT id, school_id, grade, class_no FROM story_submissions WHERE id = ? LIMIT 1",
    [id]
  );
  if (!rows.length) {
    throw httpError(404, "提交记录不存在");
  }
  const sub = rows[0];

  const allowed = await db.query(
    `SELECT 1
     FROM story_teacher_classes tc
     JOIN story_classes c ON c.id = tc.class_id
     WHERE tc.teacher_id = ?
       AND c.school_id = ? AND c.grade = ? AND c.class_no = ?
     LIMIT 1`,
    [teacherId, sub.school_id, sub.grade, sub.class_no]
  );
  if (!allowed.length) {
    throw httpError(403, "无权限重置非本班学生的提交记录");
  }

  return resetStudentSubmission(id);
}

module.exports = {
  listTeacherClasses,
  getTeacherClassScores,
  exportTeacherClassScores,
  resetTeacherStudentSubmission
};
