"use strict";

const fs = require("fs");
const path = require("path");
const db = require("../config/db");
const { addCompetitionRank } = require("../utils/rankingUtil");
const { buildWorkbookBuffer } = require("../utils/excelUtil");
const { hashPassword } = require("../utils/password");
const { UPLOAD_ROOT } = require("./submissionService");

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

async function fetchAllActiveStudentScoresWithRank() {
  const rows = await db.query(
    `SELECT
       u.id AS student_id,
       u.school_id,
       u.school_name,
       u.real_name,
       u.username,
       u.sex,
       u.grade,
       u.class_no,
       c.id AS class_id,
       c.class_key,
       c.class_name,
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
     LEFT JOIN story_classes c
       ON c.school_id = u.school_id AND c.grade = u.grade AND c.class_no = u.class_no
     LEFT JOIN story_submissions s
       ON s.student_id = u.id
     WHERE u.role = 'student' AND u.status = 0`
  );

  // Build teacher map per class_id
  const tcRows = await db.query(
    `SELECT tc.class_id, t.id AS teacher_id, t.real_name AS teacher_name
     FROM story_teacher_classes tc
     JOIN story_users t ON t.id = tc.teacher_id AND t.role = 'teacher' AND t.status = 0
     ORDER BY t.id ASC`
  );

  const teachersByClass = new Map();
  for (const row of tcRows) {
    const list = teachersByClass.get(row.class_id) || [];
    list.push({ id: row.teacher_id, name: row.teacher_name });
    teachersByClass.set(row.class_id, list);
  }

  // Group by class to compute accurate per-class standard competition rank
  const groups = new Map();
  for (const r of rows) {
    const groupKey = `${r.school_id}:${r.grade}:${r.class_no}`;
    const list = groups.get(groupKey) || [];
    const teachers = teachersByClass.get(r.class_id) || [];
    list.push({
      ...r,
      total_score: r.total_score !== null ? Number(r.total_score) : null,
      fyjzd: r.fyjzd !== null ? Number(r.fyjzd) : null,
      fylld: r.fylld !== null ? Number(r.fylld) : null,
      yydc: r.yydc !== null ? Number(r.yydc) : null,
      teacher_ids: teachers.map((t) => Number(t.id)),
      teacher_names: teachers.map((t) => t.name).join("、")
    });
    groups.set(groupKey, list);
  }

  const allRanked = [];
  for (const groupRows of groups.values()) {
    allRanked.push(...addCompetitionRank(groupRows));
  }
  // Compute each student's school-wide rank before any class/name/status filter.
  const schools = new Map();
  for (const row of allRanked) {
    const list = schools.get(row.school_id) || [];
    list.push(row);
    schools.set(row.school_id, list);
  }
  const schoolRanks = new Map();
  for (const students of schools.values()) {
    for (const row of addCompetitionRank(students)) schoolRanks.set(row.student_id, row.class_rank);
  }
  return allRanked.map(row => ({...row, school_rank:schoolRanks.get(row.student_id) ?? null}));
}

function applyAdminFilters(rows, filters = {}) {
  const {
    schoolId,
    grade,
    classNo,
    classId,
    student,
    teacherId,
    status,
    startTime,
    endTime,
    minScore,
    maxScore
  } = filters;

  const studentKw = String(student || "").trim().toLowerCase();
  const startMs = startTime ? new Date(startTime).getTime() : null;
  const endMs = endTime ? new Date(endTime).getTime() : null;
  const hasMin = minScore !== undefined && minScore !== null && String(minScore).trim() !== "";
  const hasMax = maxScore !== undefined && maxScore !== null && String(maxScore).trim() !== "";
  const minVal = hasMin ? Number(minScore) : null;
  const maxVal = hasMax ? Number(maxScore) : null;

  return rows.filter((r) => {
    if (schoolId && Number(r.school_id) !== Number(schoolId)) return false;
    if (grade && Number(r.grade) !== Number(grade)) return false;
    if (classNo && Number(r.class_no) !== Number(classNo)) return false;
    if (classId && Number(r.class_id) !== Number(classId)) return false;
    if (teacherId && !r.teacher_ids.includes(Number(teacherId))) return false;
    if (status && status !== "all" && r.status !== status) return false;

    if (studentKw) {
      const hitName = String(r.real_name || "").toLowerCase().includes(studentKw);
      const hitUser = String(r.username || "").toLowerCase().includes(studentKw);
      if (!hitName && !hitUser) return false;
    }

    if (startMs && Number.isFinite(startMs)) {
      if (!r.submitted_at || new Date(r.submitted_at).getTime() < startMs) return false;
    }
    if (endMs && Number.isFinite(endMs)) {
      if (!r.submitted_at || new Date(r.submitted_at).getTime() > endMs) return false;
    }

    if (minVal !== null && Number.isFinite(minVal)) {
      if (r.total_score === null || r.total_score < minVal) return false;
    }
    if (maxVal !== null && Number.isFinite(maxVal)) {
      if (r.total_score === null || r.total_score > maxVal) return false;
    }

    return true;
  });
}

function sortAdminRows(rows, sortBy = "total_score", sortOrder = "desc") {
  const dir = String(sortOrder).toLowerCase() === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (sortBy === "submitted_at") {
      const ta = a.submitted_at ? new Date(a.submitted_at).getTime() : -1;
      const tb = b.submitted_at ? new Date(b.submitted_at).getTime() : -1;
      if (ta !== tb) return (ta - tb) * dir;
    } else {
      const sa = a.total_score !== null ? a.total_score : -1;
      const sb = b.total_score !== null ? b.total_score : -1;
      if (sa !== sb) return (sa - sb) * dir;
    }
    if (a.school_id !== b.school_id) return a.school_id - b.school_id;
    if (a.grade !== b.grade) return a.grade - b.grade;
    if (a.class_no !== b.class_no) return a.class_no - b.class_no;
    return String(a.username).localeCompare(String(b.username), "zh-Hans-CN");
  });
}

function parsePositiveInt(raw, fallback, max = 100000) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  const floored = Math.floor(n);
  if (floored < 1) return fallback;
  return Math.min(max, floored);
}

async function queryAdminScores(filters = {}) {
  const allRows = await fetchAllActiveStudentScoresWithRank();
  const filtered = applyAdminFilters(allRows, filters);
  const sorted = sortAdminRows(filtered, filters.sortBy, filters.sortOrder);

  const page = parsePositiveInt(filters.page, 1);
  const pageSize = parsePositiveInt(filters.pageSize, 20, 200);
  const start = (page - 1) * pageSize;
  const paged = sorted.slice(start, start + pageSize);

  return {
    total: sorted.length,
    page,
    pageSize,
    rows: paged
  };
}

async function exportAdminScores(filters = {}) {
  const allRows = await fetchAllActiveStudentScoresWithRank();
  const schoolExport = filters.scope === "school";
  if (schoolExport && (!Number.isSafeInteger(Number(filters.schoolId)) || Number(filters.schoolId)<1)) {
    throw httpError(400,"请先选择要导出的学校");
  }
  const filtered = applyAdminFilters(allRows, schoolExport ? {schoolId:filters.schoolId} : filters);
  const sorted = schoolExport ? [...filtered].sort((a,b) =>
    a.grade-b.grade || a.class_no-b.class_no ||
    (a.class_rank ?? Infinity)-(b.class_rank ?? Infinity) ||
    String(a.username).localeCompare(String(b.username),"zh-Hans-CN"))
    : sortAdminRows(filtered, filters.sortBy, filters.sortOrder);

  const headers = [
    "学校",
    "年级",
    "班级",
    "班主任",
    "班级排名",
    "姓名",
    "用户名",
    "作品名称",
    "状态",
    "总分",
    "发音准确度",
    "流利度",
    "综合表达",
    "提交时间",
    "评分时间",
    "个人排名（全校）"
  ];

  const dataRows = sorted.map((r) => [
    r.school_name,
    r.grade,
    r.class_name || `${r.grade}-${r.class_no}`,
    r.teacher_names || "",
    r.class_rank !== null ? r.class_rank : "-",
    r.real_name,
    r.username,
    r.work_title || "",
    STATUS_LABELS[r.status] || r.status,
    r.total_score !== null ? r.total_score : "",
    r.fyjzd !== null ? r.fyjzd : "",
    r.fylld !== null ? r.fylld : "",
    r.yydc !== null ? r.yydc : "",
    formatDateTime(r.submitted_at),
    formatDateTime(r.scored_at),
    r.school_rank ?? "-"
  ]);

  const buffer = buildWorkbookBuffer("故事评分成绩", headers, dataRows);
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const filename = `${schoolExport ? "全校成绩_按班级排名" : "故事评分成绩导出"}_${stamp}.xlsx`;
  return { filename, buffer };
}

async function batchRescoreSubmissions(submissionIds) {
  const uniqueIds = Array.from(
    new Set((Array.isArray(submissionIds) ? submissionIds : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))
  );
  if (!uniqueIds.length) {
    throw httpError(400, "请至少选择一条已提交的评分记录");
  }

  const placeholders = uniqueIds.map(() => "?").join(",");
  const rows = await db.query(
    `SELECT id, status FROM story_submissions WHERE id IN (${placeholders})`,
    uniqueIds
  );

  const foundMap = new Map(rows.map((r) => [Number(r.id), r.status]));
  const toQueue = [];
  const skippedScoringIds = [];
  const notFoundIds = [];

  for (const id of uniqueIds) {
    const st = foundMap.get(id);
    if (!st) {
      notFoundIds.push(id);
    } else if (st === "scoring") {
      skippedScoringIds.push(id);
    } else {
      toQueue.push(id);
    }
  }

  let queuedCount = 0;
  if (toQueue.length > 0) {
    const qPlaceholders = toQueue.map(() => "?").join(",");
    const result = await db.query(
      `UPDATE story_submissions
       SET status = 'pending',
           total_score = NULL,
           fyjzd = NULL,
           fylld = NULL,
           yydc = NULL,
           pron_accuracy = NULL,
           pron_fluency = NULL,
           suggested_score = NULL,
           transcript = NULL,
           analysis_json = NULL,
           raw_response_json = NULL,
           error_message = NULL,
           scored_at = NULL
       WHERE id IN (${qPlaceholders}) AND status <> 'scoring'`,
      toQueue
    );
    queuedCount = Number(result.affectedRows || 0);
  }

  return { queuedCount, skippedScoringIds, notFoundIds };
}

async function resetStudentSubmission(submissionId) {
  const id = Number(submissionId);
  if (!Number.isInteger(id) || id <= 0) {
    throw httpError(400, "无效的记录编号");
  }

  const rows = await db.query(
    "SELECT id, status, stored_path FROM story_submissions WHERE id = ? LIMIT 1",
    [id]
  );
  if (!rows.length) {
    throw httpError(404, "提交记录不存在");
  }
  const sub = rows[0];
  if (sub.status === "scoring") {
    throw httpError(409, "该记录正在评分中，请等待评分完成后再操作");
  }

  const delRes = await db.query(
    "DELETE FROM story_submissions WHERE id = ? AND status <> 'scoring'",
    [id]
  );
  if (!delRes.affectedRows) {
    const [check] = await db.query("SELECT status FROM story_submissions WHERE id = ? LIMIT 1", [id]);
    if (check && check.status === "scoring") {
      throw httpError(409, "该记录正在评分中，请等待评分完成后再操作");
    }
    throw httpError(404, "提交记录不存在");
  }
  if (sub.stored_path) {
    const abs = path.resolve(UPLOAD_ROOT, sub.stored_path);
    if (abs.startsWith(UPLOAD_ROOT + path.sep)) {
      try {
        await fs.promises.unlink(abs);
      } catch {
        // Ignore missing file on disk
      }
    }
  }
  return { deleted: true };
}

async function listClassesWithSummary() {
  const classes = await db.query(
    `SELECT c.id, c.school_id, c.school_name, c.grade, c.class_no, c.class_key, c.class_name,
            COUNT(DISTINCT CASE WHEN u.role = 'student' AND u.status = 0 THEN u.id END) AS student_count,
            COUNT(DISTINCT CASE WHEN u.role = 'student' AND u.status = 0 AND s.id IS NOT NULL THEN u.id END) AS submitted_count,
            COUNT(DISTINCT CASE WHEN u.role = 'student' AND u.status = 0 AND s.status = 'completed' THEN u.id END) AS scored_count
     FROM story_classes c
     LEFT JOIN story_users u
       ON u.school_id = c.school_id AND u.grade = c.grade AND u.class_no = c.class_no
     LEFT JOIN story_submissions s
       ON s.student_id = u.id
     GROUP BY c.id
     ORDER BY c.school_id ASC, c.grade ASC, c.class_no ASC`
  );

  const tcRows = await db.query(
    `SELECT tc.class_id, t.id AS teacher_id, t.real_name, t.username
     FROM story_teacher_classes tc
     JOIN story_users t ON t.id = tc.teacher_id AND t.role = 'teacher'
     ORDER BY t.id ASC`
  );

  const byClass = new Map();
  for (const row of tcRows) {
    const list = byClass.get(row.class_id) || [];
    list.push({ id: row.teacher_id, real_name: row.real_name, username: row.username });
    byClass.set(row.class_id, list);
  }

  return classes.map((c) => ({
    ...c,
    teachers: byClass.get(c.id) || []
  }));
}

async function listTeachers() {
  return db.query(
    `SELECT id, school_id, school_name, real_name, username, classes, status
     FROM story_users
     WHERE role = 'teacher' AND status = 0
     ORDER BY school_id ASC, real_name ASC`
  );
}

async function listUsers({ role, keyword, classId, page = 1, pageSize = 20 } = {}) {
  const where = [];
  const params = [];
  if (role && role !== "all") {
    where.push("u.role = ?");
    params.push(role);
  }
  if (keyword && String(keyword).trim()) {
    const kw = `%${String(keyword).trim()}%`;
    where.push("(u.real_name LIKE ? OR u.username LIKE ?)");
    params.push(kw, kw);
  }
  if (classId) {
    const [cls] = await db.query("SELECT school_id, grade, class_no FROM story_classes WHERE id = ? LIMIT 1", [classId]);
    if (cls) {
      where.push("((u.role = 'student' AND u.school_id = ? AND u.grade = ? AND u.class_no = ?) OR (u.role = 'teacher' AND EXISTS (SELECT 1 FROM story_teacher_classes tc WHERE tc.teacher_id = u.id AND tc.class_id = ?)))");
      params.push(cls.school_id, cls.grade, cls.class_no, Number(classId));
    }
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const [countRow] = await db.query(`SELECT COUNT(*) AS total FROM story_users u ${whereSql}`, params);

  const safePage = parsePositiveInt(page, 1);
  const safeSize = parsePositiveInt(pageSize, 20, 200);
  const offset = (safePage - 1) * safeSize;

  const rows = await db.query(
    `SELECT u.id, u.school_id, u.school_name, u.real_name, u.username, u.sex, u.role, u.grade, u.class_no, u.classes, u.status, u.created_at
     FROM story_users u
     ${whereSql}
     ORDER BY FIELD(u.role, 'admin', 'teacher', 'student'), u.school_id ASC, u.grade ASC, u.class_no ASC, u.username ASC
     LIMIT ${safeSize} OFFSET ${offset}`,
    params
  );

  return {
    total: Number(countRow.total || 0),
    page: safePage,
    pageSize: safeSize,
    rows
  };
}

async function updateUserStatus(userId, status, actorId) {
  const id = Number(userId);
  const nextStatus = Number(status) === 1 ? 1 : 0;
  if (id === Number(actorId) && nextStatus === 1) {
    throw httpError(400, "不能禁用当前登录的管理员账号");
  }
  const result = await db.query("UPDATE story_users SET status = ? WHERE id = ?", [nextStatus, id]);
  if (!result.affectedRows) {
    throw httpError(404, "账号不存在");
  }
  return { ok: true };
}

async function resetUserPassword(userId, newPassword) {
  const id = Number(userId);
  const plain = String(newPassword || "").trim();
  if (plain.length < 6) {
    throw httpError(400, "新密码长度不能少于 6 位");
  }
  const nextHash = await hashPassword(plain);
  const result = await db.query("UPDATE story_users SET password_hash = ? WHERE id = ?", [nextHash, id]);
  if (!result.affectedRows) {
    throw httpError(404, "账号不存在");
  }
  return { ok: true };
}

async function deleteTeacher(userId, confirmation) {
  const id=Number(userId);
  if (!Number.isSafeInteger(id) || id<1) throw httpError(400,"无效的教师编号");
  return db.withTransaction(async conn => {
    const [rows]=await conn.execute("SELECT id,role,username FROM story_users WHERE id=? FOR UPDATE",[id]);
    const teacher=rows[0];
    if (!teacher) throw httpError(404,"教师账号不存在");
    if (teacher.role!=="teacher") throw httpError(400,"此操作仅支持删除教师账号");
    if (typeof confirmation!=="string" || confirmation!==teacher.username) throw httpError(400,"请输入教师用户名确认删除");
    await conn.execute("DELETE FROM story_teacher_classes WHERE teacher_id=?",[id]);
    await conn.execute("DELETE FROM story_users WHERE id=? AND role='teacher'",[id]);
    return {deleted:true};
  });
}

module.exports = {
  queryAdminScores,
  deleteTeacher,
  exportAdminScores,
  batchRescoreSubmissions,
  resetStudentSubmission,
  listClassesWithSummary,
  listTeachers,
  listUsers,
  updateUserStatus,
  resetUserPassword
};
