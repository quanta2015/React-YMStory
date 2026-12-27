"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { hashPassword, verifyPassword } = require("../utils/password");
const { parseGrade, parseClassNo, classKeyToLabel, parseTeacherClasses } = require("../utils/classUtil");
const { addCompetitionRank } = require("../utils/rankingUtil");
const { buildWorkbookBuffer, readWorkbookRows, findHeaderMapping } = require("../utils/excelUtil");

test("password hash/verify uses random salt and verifies accurately", async () => {
  const h1 = await hashPassword("123456");
  const h2 = await hashPassword("123456");
  assert.notEqual(h1, h2);
  assert.equal(await verifyPassword("123456", h1), true);
  assert.equal(await verifyPassword("wrong", h1), false);
});

test("classUtil parses numeric and Chinese grade/class labels and multi-class strings", () => {
  assert.equal(parseGrade("三年级"), 3);
  assert.equal(parseGrade("6"), 6);
  assert.equal(parseClassNo("二班"), 2);
  assert.equal(parseClassNo("12班"), 12);
  assert.equal(classKeyToLabel("3-1"), "三年级一班");
  const parsed = parseTeacherClasses("3-1、三年级二班, 4年级3班");
  assert.deepEqual(parsed.map((c) => c.classKey), ["3-1", "3-2", "4-3"]);
});

test("rankingUtil applies 1-2-2-4 standard competition ranking and excludes non-completed", () => {
  const ranked = addCompetitionRank([
    { id: 1, status: "completed", total_score: 92 },
    { id: 2, status: "completed", total_score: 90 },
    { id: 3, status: "completed", total_score: 90 },
    { id: 4, status: "completed", total_score: 88 },
    { id: 5, status: "pending", total_score: null },
    { id: 6, status: "not_submitted", total_score: null }
  ]);
  assert.deepEqual(
    ranked.map((r) => [r.id, r.class_rank]),
    [[1, 1], [2, 2], [3, 2], [4, 4], [5, null], [6, null]]
  );
});

test("excelUtil round-trips workbook and matches header aliases", () => {
  const buf = buildWorkbookBuffer("学生", ["学号", "姓名", "年级", "班级"], [["S001", "张三", "三年级", "1班"]]);
  const rows = readWorkbookRows(buf);
  const map = findHeaderMapping(rows[0], { username: ["用户名", "学号"], real_name: ["姓名"] });
  assert.equal(map.username, 0);
  assert.equal(map.real_name, 1);
  assert.equal(rows[1][0], "S001");
});
