"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const db = require("../config/db");
const { getStudentSubmissionWithRank } = require("../services/submissionService");
const { processNextPendingSubmission } = require("../services/scoringWorkerService");

test("a rejected story has no score or rank and returns only a safe explanation", async (t) => {
  const row = {id: 3, student_id: 7, stored_path: "mock.wav", status: "pending",
               total_score: null, fyjzd: null, fylld: null, yydc: null};
  t.mock.method(db, "query", async (sql, params) => {
    if (sql.includes("SET status = 'scoring'")) {
      row.status = "scoring";
      return {affectedRows: 1};
    }
    if (sql.includes("SET status = 'failed'")) {
      row.status = "failed";
      row.error_message = params[0];
      return {affectedRows: 1};
    }
    assert.match(sql, /SELECT.*id, student_id/s);
    return [row];
  });
  const user = {id: 7, grade: 3, class_no: 1};
  const outcome = await processNextPendingSubmission(async () => {
    throw new Error("录音内容重复过多，请讲述完整故事，避免反复试音或循环播放");
  });
  assert.equal(outcome.status, "failed");
  const result = await getStudentSubmissionWithRank(user);
  assert.equal(result.class_rank, null);
  assert.equal(result.submission.total_score, null);
  assert.match(result.submission.recording_issue, /重复/);
  row.error_message = "故事内容太短，internal detail";
  assert.match((await getStudentSubmissionWithRank(user)).submission.recording_issue, /30 个汉字/);
  row.error_message = "internal service error: private details";
  const unknown = await getStudentSubmissionWithRank(user);
  assert.equal(unknown.submission.recording_issue, null);
  assert.ok(!JSON.stringify(unknown).includes("private details"));
});
