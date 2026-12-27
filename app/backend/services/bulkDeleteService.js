"use strict";
const crypto = require("crypto");
const db = require("../config/db");

function problem(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}
function scope(input = {}) {
  const school = Number(input.schoolId), grade = Number(input.grade);
  const cls = input.classNo == null || input.classNo === "" ? null : Number(input.classNo);
  if (!Number.isSafeInteger(school) || school < 1 || !Number.isSafeInteger(grade) ||
      grade < 1 || grade > 6 || (cls !== null && (!Number.isSafeInteger(cls) || cls < 1))) {
    throw problem(400, "请选择学校、年级及有效班级");
  }
  return { school, grade, cls };
}
function query(s) {
  return {sql: "SELECT id FROM story_users WHERE role='student' AND school_id=? AND grade=?" +
    (s.cls === null ? "" : " AND class_no=?") + " ORDER BY id",
    params: s.cls === null ? [s.school,s.grade] : [s.school,s.grade,s.cls]};
}
function fingerprint(s, ids) {
  return crypto.createHash("sha256").update(JSON.stringify([s,ids])).digest("hex");
}
async function preview(input) {
  const s=scope(input), q=query(s);
  const users=await db.query(q.sql,q.params), ids=users.map(x=>Number(x.id));
  const [counts]=await db.query("SELECT COUNT(*) AS submissions FROM story_submissions s JOIN story_users u ON u.id=s.student_id WHERE u.role='student' AND u.school_id=? AND u.grade=?" +
    (s.cls===null?"":" AND u.class_no=?"), q.params);
  return {count:ids.length, submissions:Number(counts.submissions), fingerprint:fingerprint(s,ids)};
}
async function remove(input) {
  const s=scope(input), q=query(s);
  return db.withTransaction(async conn=>{
    const [users]=await conn.execute(q.sql+" FOR UPDATE",q.params);
    const ids=users.map(x=>Number(x.id));
    if(!ids.length) throw problem(400,"没有可删除的学生");
    if(input.fingerprint!==fingerprint(s,ids) || input.confirmation!==String(ids.length))
      throw problem(409,"人数已变化或确认人数不匹配，请重新预览");
    const marks=ids.map(()=>"?").join(",");
    const [jobs]=await conn.execute("SELECT status FROM story_submissions WHERE student_id IN ("+marks+") FOR UPDATE",ids);
    if(jobs.some(x=>x.status==="scoring")) throw problem(409,"范围内有作品正在评分，请稍后重试");
    await conn.execute("DELETE FROM story_users WHERE role='student' AND id IN ("+marks+")",ids);
    return {deleted:ids.length};
  });
}
module.exports={preview,remove,scope};
