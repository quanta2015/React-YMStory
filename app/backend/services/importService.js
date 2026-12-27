"use strict";

const db = require("../config/db");
const { hashPassword } = require("../utils/password");
const {
  parseGrade,
  parseClassNo,
  formatClassKey,
  classKeyToLabel,
  parseTeacherClassesDetailed
} = require("../utils/classUtil");
const { findHeaderMapping, readMappedCell, readWorkbookRows, buildWorkbookBuffer } = require("../utils/excelUtil");

const { normalizeSchoolName } = require("../utils/schoolUtil");

const DEFAULT_SCHOOL_NAME = "默认学校";
const DEFAULT_IMPORT_PASSWORD = process.env.DEFAULT_IMPORT_PASSWORD || "123456";

const STUDENT_HEADER_ALIASES = {
  school_name: ["学校", "学校名称", "所属学校", "school", "schoolname"],
  grade: ["年级", "grade"],
  class_no: ["班级", "班号", "班级序号", "class", "classno"],
  real_name: ["姓名", "学生姓名", "真实姓名", "name", "realname"],
  username: ["用户名", "学号", "账号", "登录名", "username", "studentno"],
  password: ["密码", "初始密码", "password"],
  sex: ["性别", "sex", "gender"]
};

const TEACHER_HEADER_ALIASES = {
  school_name: ["学校", "学校名称", "所属学校", "school", "schoolname"],
  real_name: ["姓名", "教师姓名", "班主任姓名", "真实姓名", "name", "realname"],
  username: ["用户名", "工号", "账号", "登录名", "username", "teacherno"],
  password: ["密码", "初始密码", "password"],
  classes: ["管理班级", "所带班级", "班级", "任教班级", "负责班级", "classes"],
  grade: ["年级", "grade"],
  class_no: ["班号", "班级序号", "classno"],
  sex: ["性别", "sex", "gender"]
};

async function ensureSchool(conn, rawSchoolName) {
  const schoolName = normalizeSchoolName(rawSchoolName);
  if (schoolName === DEFAULT_SCHOOL_NAME) {
    await conn.execute("INSERT IGNORE INTO story_schools (id, name) VALUES (1, ?)", [DEFAULT_SCHOOL_NAME]);
    return { id: 1, name: DEFAULT_SCHOOL_NAME };
  }
  await conn.execute("INSERT IGNORE INTO story_schools (name) VALUES (?)", [schoolName]);
  const [rows] = await conn.execute("SELECT id, name FROM story_schools WHERE name = ? LIMIT 1", [schoolName]);
  return rows[0];
}

async function ensureClass(conn, school, grade, classNo) {
  const classKey = formatClassKey(grade, classNo);
  const className = classKeyToLabel(classKey);
  await conn.execute(
    `INSERT IGNORE INTO story_classes (school_id, school_name, grade, class_no, class_key, class_name)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [school.id, school.name, grade, classNo, classKey, className]
  );
  const [rows] = await conn.execute(
    "SELECT id, school_id, school_name, grade, class_no, class_key, class_name FROM story_classes WHERE school_id = ? AND grade = ? AND class_no = ? LIMIT 1",
    [school.id, grade, classNo]
  );
  return rows[0];
}

function isEmptyRow(row) {
  return !Array.isArray(row) || row.every((cell) => String(cell ?? "").trim() === "");
}

async function importStudentsExcel(buffer) {
  const rows = readWorkbookRows(buffer);
  if (rows.length < 2) {
    const err = new Error("Excel 文件为空或缺少数据行");
    err.statusCode = 400;
    throw err;
  }

  const mapping = findHeaderMapping(rows[0], STUDENT_HEADER_ALIASES);
  for (const required of ["grade", "class_no", "real_name", "username"]) {
    if (mapping[required] === undefined) {
      const err = new Error(`缺少必需列：${required}（请参考标准学生模板表头）`);
      err.statusCode = 400;
      throw err;
    }
  }

  const summary = { inserted: 0, updated: 0, failed: 0, errors: [], generatedAccounts: [] };

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    const rowNo = i + 1;
    if (isEmptyRow(row)) continue;

    const schoolName = readMappedCell(row, mapping, "school_name");
    const grade = parseGrade(readMappedCell(row, mapping, "grade"));
    const classNo = parseClassNo(readMappedCell(row, mapping, "class_no"));
    const realName = readMappedCell(row, mapping, "real_name");
    const username = readMappedCell(row, mapping, "username");
    const rawPassword = readMappedCell(row, mapping, "password");
    const sex = readMappedCell(row, mapping, "sex") || null;

    if (!username || !realName) {
      summary.failed += 1;
      summary.errors.push({ row: rowNo, username, reason: "姓名和用户名不能为空" });
      continue;
    }
    if (!grade || !classNo) {
      summary.failed += 1;
      summary.errors.push({ row: rowNo, username, reason: "年级或班级格式无效" });
      continue;
    }

    try {
      await db.withTransaction(async (conn) => {
        const school = await ensureSchool(conn, schoolName);
        await ensureClass(conn, school, grade, classNo);

        const [existing] = await conn.execute(
          "SELECT id, role FROM story_users WHERE username = ? LIMIT 1",
          [username]
        );

        if (existing.length > 0) {
          const user = existing[0];
          if (user.role !== "student") {
            throw new Error(`角色冲突：账号 '${username}' 已存在且角色为 ${user.role}`);
          }
          if (rawPassword) {
            const nextHash = await hashPassword(rawPassword);
            await conn.execute(
              `UPDATE story_users
               SET school_id = ?, school_name = ?, real_name = ?, sex = ?, grade = ?, class_no = ?, password_hash = ?
               WHERE id = ?`,
              [school.id, school.name, realName, sex, grade, classNo, nextHash, user.id]
            );
          } else {
            await conn.execute(
              `UPDATE story_users
               SET school_id = ?, school_name = ?, real_name = ?, sex = ?, grade = ?, class_no = ?
               WHERE id = ?`,
              [school.id, school.name, realName, sex, grade, classNo, user.id]
            );
          }
          await conn.execute(
            "UPDATE story_submissions SET school_id = ?, grade = ?, class_no = ? WHERE student_id = ?",
            [school.id, grade, classNo, user.id]
          );
          summary.updated += 1;
        } else {
          const plainPass = rawPassword || DEFAULT_IMPORT_PASSWORD;
          const passwordHash = await hashPassword(plainPass);
          await conn.execute(
            `INSERT INTO story_users (school_id, school_name, real_name, username, password_hash, sex, role, grade, class_no, status)
             VALUES (?, ?, ?, ?, ?, ?, 'student', ?, ?, 0)`,
            [school.id, school.name, realName, username, passwordHash, sex, grade, classNo]
          );
          summary.inserted += 1;
          if (!rawPassword) {
            summary.generatedAccounts.push({
              role: "学生",
              school_name: school.name,
              class_name: classKeyToLabel(formatClassKey(grade, classNo)),
              real_name: realName,
              username,
              password: plainPass
            });
          }
        }
      });
    } catch (err) {
      summary.failed += 1;
      summary.errors.push({ row: rowNo, username, reason: err.message });
    }
  }

  return summary;
}

async function importTeachersExcel(buffer) {
  const rows = readWorkbookRows(buffer);
  if (rows.length < 2) {
    const err = new Error("Excel 文件为空或缺少数据行");
    err.statusCode = 400;
    throw err;
  }

  const mapping = findHeaderMapping(rows[0], TEACHER_HEADER_ALIASES);
  for (const required of ["real_name", "username"]) {
    if (mapping[required] === undefined) {
      const err = new Error(`缺少必需列：${required}（请参考标准教师模板表头）`);
      err.statusCode = 400;
      throw err;
    }
  }
  if (mapping.classes === undefined && (mapping.grade === undefined || mapping.class_no === undefined)) {
    const err = new Error("缺少“管理班级”列（或“年级”+“班号”列）");
    err.statusCode = 400;
    throw err;
  }

  const summary = { inserted: 0, updated: 0, failed: 0, errors: [], generatedAccounts: [] };

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    const rowNo = i + 1;
    if (isEmptyRow(row)) continue;

    const schoolName = readMappedCell(row, mapping, "school_name");
    const realName = readMappedCell(row, mapping, "real_name");
    const username = readMappedCell(row, mapping, "username");
    const rawPassword = readMappedCell(row, mapping, "password");
    const sex = readMappedCell(row, mapping, "sex") || null;
    const rawClasses = readMappedCell(row, mapping, "classes");
    const fallbackGrade = readMappedCell(row, mapping, "grade");
    const fallbackClassNo = readMappedCell(row, mapping, "class_no");

    if (!username || !realName) {
      summary.failed += 1;
      summary.errors.push({ row: rowNo, username, reason: "姓名和用户名不能为空" });
      continue;
    }

    const { classes: parsedClasses, invalidTokens } = parseTeacherClassesDetailed(
      rawClasses,
      fallbackGrade || null,
      fallbackClassNo || null
    );
    if (invalidTokens.length > 0) {
      summary.failed += 1;
      summary.errors.push({
        row: rowNo,
        username,
        reason: `管理班级包含无法识别的项：${invalidTokens.join("、")}（示例：3-1 或 三年级一班）`
      });
      continue;
    }
    if (!parsedClasses.length) {
      summary.failed += 1;
      summary.errors.push({ row: rowNo, username, reason: "管理班级格式无效（示例：3-1 或 三年级一班）" });
      continue;
    }

    const classKeysJson = JSON.stringify(parsedClasses.map((c) => c.classKey));

    try {
      await db.withTransaction(async (conn) => {
        const school = await ensureSchool(conn, schoolName);
        const classRows = [];
        for (const item of parsedClasses) {
          classRows.push(await ensureClass(conn, school, item.grade, item.classNo));
        }

        const [existing] = await conn.execute(
          "SELECT id, role FROM story_users WHERE username = ? LIMIT 1",
          [username]
        );

        let teacherId;
        if (existing.length > 0) {
          const user = existing[0];
          if (user.role !== "teacher") {
            throw new Error(`角色冲突：账号 '${username}' 已存在且角色为 ${user.role}`);
          }
          teacherId = user.id;
          if (rawPassword) {
            const nextHash = await hashPassword(rawPassword);
            await conn.execute(
              `UPDATE story_users
               SET school_id = ?, school_name = ?, real_name = ?, sex = ?, classes = ?, password_hash = ?
               WHERE id = ?`,
              [school.id, school.name, realName, sex, classKeysJson, nextHash, teacherId]
            );
          } else {
            await conn.execute(
              `UPDATE story_users
               SET school_id = ?, school_name = ?, real_name = ?, sex = ?, classes = ?
               WHERE id = ?`,
              [school.id, school.name, realName, sex, classKeysJson, teacherId]
            );
          }
          summary.updated += 1;
        } else {
          const plainPass = rawPassword || DEFAULT_IMPORT_PASSWORD;
          const passwordHash = await hashPassword(plainPass);
          const [insertRes] = await conn.execute(
            `INSERT INTO story_users (school_id, school_name, real_name, username, password_hash, sex, role, classes, status)
             VALUES (?, ?, ?, ?, ?, ?, 'teacher', ?, 0)`,
            [school.id, school.name, realName, username, passwordHash, sex, classKeysJson]
          );
          teacherId = insertRes.insertId;
          summary.inserted += 1;
          if (!rawPassword) {
            summary.generatedAccounts.push({
              role: "班主任",
              school_name: school.name,
              class_name: parsedClasses.map((c) => c.className).join("、"),
              real_name: realName,
              username,
              password: plainPass
            });
          }
        }

        // Replace bindings with latest Excel truth
        await conn.execute("DELETE FROM story_teacher_classes WHERE teacher_id = ?", [teacherId]);
        for (const cls of classRows) {
          await conn.execute(
            "INSERT IGNORE INTO story_teacher_classes (teacher_id, class_id) VALUES (?, ?)",
            [teacherId, cls.id]
          );
        }
      });
    } catch (err) {
      summary.failed += 1;
      summary.errors.push({ row: rowNo, username, reason: err.message });
    }
  }

  return summary;
}

function buildStudentTemplateBuffer() {
  return buildWorkbookBuffer(
    "学生导入模板",
    ["学校名称", "年级", "班级", "姓名", "用户名", "密码", "性别"],
    [
      ["云会小学双陈校区", "三年级", "1班", "张三", "2026030101", "", "男"],
      ["云会小学西山校区", "3", "2", "李四", "2026030201", "123456", "女"]
    ]
  );
}

function buildTeacherTemplateBuffer() {
  return buildWorkbookBuffer(
    "教师导入模板",
    ["学校名称", "姓名", "用户名", "密码", "管理班级", "性别"],
    [
      ["云会小学双陈校区", "王老师", "teacher01", "", "3-1", "女"],
      ["云会小学西山校区", "陈老师", "teacher02", "123456", "三年级二班、四年级一班", "男"]
    ]
  );
}

function buildCredentialsExportBuffer(accounts) {
  const rows = (Array.isArray(accounts) ? accounts : []).map((a) => [
    a.role || "",
    a.school_name || "",
    a.class_name || "",
    a.real_name || "",
    a.username || "",
    a.password || ""
  ]);
  return buildWorkbookBuffer(
    "导入账号密码表",
    ["角色", "学校", "班级", "姓名", "用户名", "初始密码"],
    rows
  );
}

module.exports = {
  importStudentsExcel,
  importTeachersExcel,
  buildStudentTemplateBuffer,
  buildTeacherTemplateBuffer,
  buildCredentialsExportBuffer
};
