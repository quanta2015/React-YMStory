"use strict";

const express = require("express");
const { requireAuth, requireRole } = require("../middleware/auth");
const { login, changePassword, sanitizeUser } = require("../services/authService");

const router = express.Router();

router.post("/login", async (req, res, next) => {
  try {
    const result = await login(req.body || {});
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ user: sanitizeUser(req.user) });
});

router.post("/change-password", requireAuth, requireRole("admin", "teacher"), async (req, res, next) => {
  try {
    await changePassword(req.user.id, req.body || {});
    res.json({ message: "密码修改成功" });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
