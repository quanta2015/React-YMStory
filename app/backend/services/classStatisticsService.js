"use strict";
const db = require("../config/db");

function rankClasses(rows) {
  const sorted = rows.map(row => ({
    ...row,
    student_count: Number(row.student_count),
    submitted_count: Number(row.submitted_count),
    scored_count: Number(row.scored_count),
    average_score: row.average_score == null ? null : Number(row.average_score),
    highest_score: row.highest_score == null ? null : Number(row.highest_score),
    lowest_score: row.lowest_score == null ? null : Number(row.lowest_score),
    completion_rate: Number(row.student_count) ? Math.round(Number(row.scored_count) / Number(row.student_count) * 10000) / 100 : 0
  })).sort((a,b) => (b.average_score ?? -1) - (a.average_score ?? -1) ||
    a.school_id-b.school_id || a.grade-b.grade || a.class_no-b.class_no);
  let previous, rank;
  return sorted.map((row,index) => {
    if (row.average_score == null) return {...row, rank:null};
    if (row.average_score !== previous) rank=index+1;
    previous=row.average_score;
    return {...row,rank};
  });
}

async function queryClassStatistics(filters={}) {
  const where=[], params=[];
  for (const [key,column] of [["schoolId","c.school_id"],["grade","c.grade"],["classId","c.id"]]) {
    if (filters[key] == null || filters[key] === "") continue;
    const value=Number(filters[key]);
    if (!Number.isSafeInteger(value) || value<1 || (key==="grade" && value>6)) {
      const error=new Error("统计筛选条件无效"); error.statusCode=400; throw error;
    }
    where.push(column+" = ?"); params.push(value);
  }
  if (filters.teacherId) {
    const value=Number(filters.teacherId);
    if (!Number.isSafeInteger(value)||value<1) {const error=new Error("教师编号无效");error.statusCode=400;throw error;}
    where.push("EXISTS (SELECT 1 FROM story_teacher_classes tc WHERE tc.class_id=c.id AND tc.teacher_id=?)");
    params.push(value);
  }
  const rows=await db.query(`SELECT c.id AS class_id,c.school_id,c.school_name,c.grade,c.class_no,c.class_name,
    COUNT(u.id) AS student_count,
    COUNT(s.id) AS submitted_count,
    COUNT(CASE WHEN s.status='completed' AND s.total_score IS NOT NULL THEN 1 END) AS scored_count,
    ROUND(AVG(CASE WHEN s.status='completed' THEN s.total_score END),2) AS average_score,
    MAX(CASE WHEN s.status='completed' THEN s.total_score END) AS highest_score,
    MIN(CASE WHEN s.status='completed' THEN s.total_score END) AS lowest_score
    FROM story_classes c
    LEFT JOIN story_users u ON u.school_id=c.school_id AND u.grade=c.grade AND u.class_no=c.class_no
      AND u.role='student' AND u.status=0
    LEFT JOIN story_submissions s ON s.student_id=u.id
    ${where.length ? "WHERE "+where.join(" AND ") : ""}
    GROUP BY c.id ORDER BY c.school_id,c.grade,c.class_no`,params);
  return {rows:rankClasses(rows)};
}
async function queryClassRanking(classId, filters={}) {
  const id=Number(classId);
  if (!Number.isSafeInteger(id)||id<1) {
    const error=new Error("班级编号无效");error.statusCode=400;throw error;
  }
  const [classInfo]=await db.query("SELECT id,school_id,school_name,grade,class_no,class_name FROM story_classes WHERE id=?",[id]);
  if (!classInfo) {const error=new Error("班级不存在");error.statusCode=404;throw error;}
  const page=Number(filters.page ?? 1),pageSize=Number(filters.pageSize ?? 20);
  if (!Number.isSafeInteger(page)||page<1||!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>100) {
    const error=new Error("分页参数无效");error.statusCode=400;throw error;
  }
  const students=await db.query(
    `SELECT u.id AS student_id,u.real_name,u.username,s.work_title,
       COALESCE(s.status,'not_submitted') AS status,s.total_score,s.fyjzd,s.fylld,s.yydc
     FROM story_users u LEFT JOIN story_submissions s ON s.student_id=u.id
     WHERE u.role='student' AND u.status=0 AND u.school_id=? AND u.grade=? AND u.class_no=? ORDER BY u.username,u.id`,
    [classInfo.school_id,classInfo.grade,classInfo.class_no]);
  const ranked=require("../utils/rankingUtil").addCompetitionRank(students);
  const {rows}=await queryClassStatistics({schoolId:classInfo.school_id});
  const summary=rows.find(row=>Number(row.class_id)===id);
  return {classInfo,summary,total:ranked.length,page,pageSize,
    rows:ranked.slice((page-1)*pageSize,page*pageSize)};
}

module.exports={queryClassStatistics,rankClasses,queryClassRanking};
