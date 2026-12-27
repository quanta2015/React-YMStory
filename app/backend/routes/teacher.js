"use strict";

const express = require("express");
const { requireAuth, requireRole } = require("../middleware/auth");
const {
  listTeacherClasses,
  getTeacherClassScores,
  exportTeacherClassScores,
  resetTeacherStudentSubmission
} = require("../services/teacherService");

const router = express.Router();
router.use(requireAuth, requireRole("teacher"));

router.get("/classes", async (req, res, next) => {
  try {
    const classes = await listTeacherClasses(req.user.id);
    return res.json({ classes });
  } catch (err) {
    return next(err);
  }
});

router.get("/scores", async (req, res, next) => {
  try {
    const data = await getTeacherClassScores(req.user.id, req.query.classId);
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

router.get("/scores/export", async (req, res, next) => {
  try {
    const { filename, buffer } = await exportTeacherClassScores(req.user.id, req.query.classId);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
    return res.send(buffer);
  } catch (err) {
    return next(err);
  }
});

router.delete("/submissions/:id", async (req, res, next) => {
  try {
    await resetTeacherStudentSubmission(req.user.id, req.params.id);
    return res.json({ message: "已重置该学生提交资格，学生可重新上传一次" });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
