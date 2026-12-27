"use strict";

const path = require("path");
const express = require("express");
const multer = require("multer");
const { requireAuth, requireRole } = require("../middleware/auth");
const {
  importStudentsExcel,
  importTeachersExcel,
  buildStudentTemplateBuffer,
  buildTeacherTemplateBuffer,
  buildCredentialsExportBuffer
} = require("../services/importService");
const {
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
} = require("../services/adminService");

const router = express.Router();
const excelUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (ext !== ".xlsx" && ext !== ".xls") {
      const err = new Error("仅支持 .xlsx 或 .xls 格式的 Excel 文件");
      err.statusCode = 400;
      return cb(err);
    }
    return cb(null, true);
  }
});

router.use(requireAuth, requireRole("admin"));

// Templates & Excel Import
router.get("/templates/students", (req, res) => {
  const buffer = buildStudentTemplateBuffer();
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent("学生导入模板.xlsx")}`);
  res.send(buffer);
});

router.get("/templates/teachers", (req, res) => {
  const buffer = buildTeacherTemplateBuffer();
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent("教师导入模板.xlsx")}`);
  res.send(buffer);
});

router.post("/import/students", excelUpload.single("file"), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: "请上传 Excel 文件" });
    }
    const result = await importStudentsExcel(req.file.buffer);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

router.post("/import/teachers", excelUpload.single("file"), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: "请上传 Excel 文件" });
    }
    const result = await importTeachersExcel(req.file.buffer);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

router.post("/import/export-credentials", (req, res) => {
  const accounts = Array.isArray(req.body?.accounts) ? req.body.accounts : [];
  if (!accounts.length) {
    return res.status(400).json({ message: "没有可导出的账号记录" });
  }
  const buffer = buildCredentialsExportBuffer(accounts);
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(`本次导入账号密码表_${stamp}.xlsx`)}`);
  return res.send(buffer);
});

// Classes & Teachers metadata
router.get("/classes", async (req, res, next) => {
  try {
    const classes = await listClassesWithSummary();
    return res.json({ classes });
  } catch (err) {
    return next(err);
  }
});

router.get("/class-statistics", async (req,res,next) => {
  try { res.json(await require("../services/classStatisticsService").queryClassStatistics(req.query)); }
  catch(error) { next(error); }
});

router.get("/classes/:id/rankings",async(req,res,next)=>{
  try { res.json(await require("../services/classStatisticsService").queryClassRanking(req.params.id,req.query)); }
  catch(error) { next(error); }
});

router.delete("/teachers/:id", async (req,res,next) => {
  try {
    await deleteTeacher(req.params.id,req.body?.confirmation);
    res.json({message:"教师账号已删除，班级和学生成绩保留"});
  } catch(error) { next(error); }
});

router.get("/teachers", async (req, res, next) => {
  try {
    const teachers = await listTeachers();
    return res.json({ teachers });
  } catch (err) {
    return next(err);
  }
});

// Scores query, export, batch rescore, reset
router.get("/scores", async (req, res, next) => {
  try {
    const data = await queryAdminScores(req.query);
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

router.get("/scores/export", async (req, res, next) => {
  try {
    const { filename, buffer } = await exportAdminScores(req.query);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
    return res.send(buffer);
  } catch (err) {
    return next(err);
  }
});

router.post("/submissions/rescore", async (req, res, next) => {
  try {
    const ids = req.body && req.body.submission_ids ? req.body.submission_ids : [];
    const result = await batchRescoreSubmissions(ids);
    return res.json({
      message: `已提交 ${result.queuedCount} 条记录进入重新评分队列`,
      ...result
    });
  } catch (err) {
    return next(err);
  }
});

router.delete("/submissions/:id", async (req, res, next) => {
  try {
    await resetStudentSubmission(req.params.id);
    return res.json({ message: "已重置该学生提交资格，学生可重新上传一次" });
  } catch (err) {
    return next(err);
  }
});

// Student deletion is restricted to an explicitly previewed school and grade.
router.post("/users/bulk-delete/preview", async (req, res, next) => {
  try { res.json(await require("../services/bulkDeleteService").preview(req.body)); }
  catch (err) { next(err); }
});
router.post("/users/bulk-delete", async (req, res, next) => {
  try { res.json(await require("../services/bulkDeleteService").remove(req.body)); }
  catch (err) { next(err); }
});

// User management
router.get("/users", async (req, res, next) => {
  try {
    const data = await listUsers(req.query);
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

router.patch("/users/:id/status", async (req, res, next) => {
  try {
    await updateUserStatus(req.params.id, req.body?.status, req.user.id);
    return res.json({ message: "状态已更新" });
  } catch (err) {
    return next(err);
  }
});

router.post("/users/:id/reset-password", async (req, res, next) => {
  try {
    await resetUserPassword(req.params.id, req.body?.newPassword);
    return res.json({ message: "密码已重置" });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
