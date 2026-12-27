"use strict";

require("dotenv").config();
const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");
const { hashPassword } = require("../utils/password");

async function initDatabase() {
  const host = process.env.DB_HOST || "127.0.0.1";
  const port = Number(process.env.DB_PORT || 3306);
  const user = process.env.DB_USER || "root";
  const password = process.env.DB_PASSWORD !== undefined ? process.env.DB_PASSWORD : "";
  const dbName = process.env.DB_NAME || "ym_story";
  const adminUser = process.env.DEFAULT_ADMIN_USER || "admin";
  const adminPass = process.env.DEFAULT_ADMIN_PASS || "Admin@123456";

  const conn = await mysql.createConnection({
    host,
    port,
    user,
    password,
    multipleStatements: true,
    charset: "utf8mb4",
    allowPublicKeyRetrieval: true
  });

  try {
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
    await conn.query(`USE \`${dbName}\``);

    const schemaSql = fs.readFileSync(path.join(__dirname, "../sql/schema.sql"), "utf8");
    await conn.query(schemaSql);

    // Idempotent column migration for existing databases
    const [workTitleCol] = await conn.execute(
      `SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'story_submissions' AND COLUMN_NAME = 'work_title'
       LIMIT 1`,
      [dbName]
    );
    if (workTitleCol.length === 0) {
      await conn.query(
        `ALTER TABLE story_submissions
         ADD COLUMN work_title VARCHAR(100) DEFAULT NULL COMMENT '学生填写的作品名称' AFTER original_filename`
      );
      console.log("[init-db] Added column story_submissions.work_title.");
    }

    const [existing] = await conn.execute("SELECT id FROM story_users WHERE username = ?", [adminUser]);
    if (existing.length === 0) {
      const passwordHash = await hashPassword(adminPass);
      await conn.execute(
        `INSERT INTO story_users (school_id, school_name, real_name, username, password_hash, role, status)
         VALUES (1, '默认学校', '系统管理员', ?, ?, 'admin', 0)`,
        [adminUser, passwordHash]
      );
      console.log(`[init-db] Created default admin account: ${adminUser}`);
    } else {
      console.log(`[init-db] Admin account '${adminUser}' already exists.`);
    }

    console.log(`[init-db] Database '${dbName}' initialized successfully.`);
  } finally {
    await conn.end();
  }
}

if (require.main === module) {
  initDatabase().catch((err) => {
    console.error("[init-db] Failed:", err);
    process.exit(1);
  });
}

module.exports = { initDatabase };
