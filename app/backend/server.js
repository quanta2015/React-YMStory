"use strict";

require("dotenv").config();
const fs = require("fs");
const path = require("path");
const express = require("express");
const cors = require("cors");
const compression = require("compression");
const db = require("./config/db");
const { getJwtSecret } = require("./middleware/auth");

const authRouter = require("./routes/auth");
const studentRouter = require("./routes/student");
const teacherRouter = require("./routes/teacher");
const adminRouter = require("./routes/admin");
const audioRouter = require("./routes/audio");

function createApp() {
  const app = express();
  app.use(cors());
  app.use(compression());
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", async (_req, res) => {
    try {
      await db.query("SELECT 1");
      res.json({ status: "ok", service: "ym-story-backend" });
    } catch (err) {
      console.error("[health] Database check failed:", err.message);
      res.status(503).json({ status: "error", message: "服务暂不可用" });
    }
  });

  app.use("/api/auth", authRouter);
  app.use("/api/student", studentRouter);
  app.use("/api/teacher", teacherRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/audio", audioRouter);

  // Return JSON 404 for unmatched /api routes (including bare /api)
  app.use(/^\/api(\/|$)/, (_req, res) => {
    res.status(404).json({ message: "接口不存在" });
  });

  // Serve built React frontend in production (when bundled into backend/public by deploy.sh)
  const publicDir = path.join(__dirname, "public");
  const indexHtml = path.join(publicDir, "index.html");
  if (fs.existsSync(indexHtml)) {
    app.use(express.static(publicDir, { maxAge: "7d", index: false }));
    app.get(/^(?!\/(?:api|assets)(\/|$)).*/, (_req, res) => {
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(indexHtml);
    });
  }

  app.use((err, _req, res, _next) => {
    if (err && err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ message: "上传文件超过大小限制" });
    }
    const status = err.statusCode || err.status || 500;
    if (status >= 500) {
      console.error("[server] Unhandled error:", err);
    }
    return res.status(status).json({
      message: status >= 500 ? "服务器内部错误，请稍后重试" : err.message
    });
  });

  return app;
}

if (require.main === module) {
  // Fail fast if JWT_SECRET is missing or too short
  getJwtSecret();
  const port = Number(process.env.PORT || 3001);
  const app = createApp();
  app.listen(port, "0.0.0.0", () => {
    console.log(`[server] YMStory backend listening on http://127.0.0.1:${port}`);
  });
}

module.exports = { createApp };
