"use strict";

const path = require("path");
const db = require("../config/db");
const { UPLOAD_ROOT } = require("./submissionService");
const { evaluateAudioFile } = require("./scoringClient");

async function recoverStaleScoringRows() {
  const result = await db.query(
    "UPDATE story_submissions SET status = 'pending' WHERE status = 'scoring'"
  );
  return Number(result.affectedRows || 0);
}

async function processNextPendingSubmission(evaluatorFn = evaluateAudioFile, isReady) {
  const candidates = await db.query(
    `SELECT id, student_id, original_filename, stored_path
     FROM story_submissions
     WHERE status = 'pending'
     ORDER BY submitted_at ASC, id ASC
     LIMIT 1`
  );

  if (!candidates.length) {
    return { processed: false };
  }
  if (isReady && !(await isReady())) {
    return { processed: false, waitingForModel: true };
  }

  const job = candidates[0];
  const claim = await db.query(
    `UPDATE story_submissions
     SET status = 'scoring', error_message = NULL
     WHERE id = ? AND status = 'pending'`,
    [job.id]
  );

  if (!claim.affectedRows) {
    return { processed: false };
  }

  const absolutePath = path.resolve(UPLOAD_ROOT, job.stored_path);
  if (!absolutePath.startsWith(UPLOAD_ROOT + path.sep)) {
    await db.query(
      `UPDATE story_submissions SET status = 'failed', error_message = ?, scored_at = NULL WHERE id = ? AND status = 'scoring'`,
      ["非法的音频存储路径", job.id]
    );
    return { processed: true, submissionId: job.id, status: "failed", error: "非法的音频存储路径" };
  }

  try {
    const scored = await evaluatorFn({
      filePath: absolutePath,
      originalFilename: job.original_filename,
      sessionId: `sub_${job.id}`
    });

    await db.query(
      `UPDATE story_submissions
       SET status = 'completed',
           total_score = ?,
           fyjzd = ?,
           fylld = ?,
           yydc = ?,
           pron_accuracy = ?,
           pron_fluency = ?,
           suggested_score = ?,
           transcript = ?,
           analysis_json = ?,
           raw_response_json = ?,
           error_message = NULL,
           scored_at = CURRENT_TIMESTAMP
       WHERE id = ? AND status = 'scoring'`,
      [
        scored.totalScore,
        scored.fyjzd,
        scored.fylld,
        scored.yydc,
        scored.pronAccuracy,
        scored.pronFluency,
        scored.suggestedScore,
        scored.transcript,
        JSON.stringify(scored.analysis || {}),
        JSON.stringify(scored.rawResponse || {}),
        job.id
      ]
    );

    return { processed: true, submissionId: job.id, status: "completed", totalScore: scored.totalScore };
  } catch (err) {
    const msg = String(err && err.message ? err.message : "评分失败").slice(0, 500);
    await db.query(
      `UPDATE story_submissions
       SET status = 'failed', error_message = ?, scored_at = NULL
       WHERE id = ? AND status = 'scoring'`,
      [msg, job.id]
    );
    return { processed: true, submissionId: job.id, status: "failed", error: msg };
  }
}

module.exports = {
  recoverStaleScoringRows,
  processNextPendingSubmission
};
