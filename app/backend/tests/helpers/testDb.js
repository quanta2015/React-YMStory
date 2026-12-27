"use strict";

const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");

// Force isolated test database BEFORE requiring config/db
require("dotenv").config({ path: path.join(__dirname, "../../.env") });
process.env.DB_NAME = process.env.TEST_DB_NAME || "ym_story_test";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret";

const db = require("../../config/db");

async function setupTestDb() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD !== undefined ? process.env.DB_PASSWORD : "",
    multipleStatements: true,
    charset: "utf8mb4"
  });
  try {
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${process.env.DB_NAME}\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
    await conn.query(`USE \`${process.env.DB_NAME}\``);
    const schemaSql = fs.readFileSync(path.join(__dirname, "../../sql/schema.sql"), "utf8");
    await conn.query(schemaSql);
  } finally {
    await conn.end();
  }
}

async function resetTestDb() {
  await db.query("SET FOREIGN_KEY_CHECKS = 0");
  await db.query("TRUNCATE TABLE story_submissions");
  await db.query("TRUNCATE TABLE story_teacher_classes");
  await db.query("TRUNCATE TABLE story_classes");
  await db.query("TRUNCATE TABLE story_users");
  await db.query("TRUNCATE TABLE story_schools");
  await db.query("INSERT INTO story_schools (id, name) VALUES (1, '默认学校')");
  await db.query("SET FOREIGN_KEY_CHECKS = 1");
}

async function teardownTestDb() {
  await db.closePool();
}

module.exports = {
  db,
  setupTestDb,
  resetTestDb,
  teardownTestDb
};
