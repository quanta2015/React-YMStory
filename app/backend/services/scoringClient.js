"use strict";

const fs = require("fs");
const path = require("path");

const DEFAULT_SOE_URL = process.env.SOE_API_URL || "http://127.0.0.1:8765";
const DEFAULT_SCORE_COEFF = Number(process.env.SOE_SCORE_COEFF || 2.0);
const DEFAULT_TIMEOUT_MS = Number(process.env.SOE_TIMEOUT_MS || 180_000);

async function isScoringReady(soeApiUrl = DEFAULT_SOE_URL) {
  try {
    const response = await fetch(`${soeApiUrl.replace(/\/+$/, "")}/readyz`, {
      signal: AbortSignal.timeout(3000)
    });
    return response.ok && (await response.json()).ready === true;
  } catch {
    return false;
  }
}

function mimeForExt(filename) {
  const ext = path.extname(String(filename || "")).toLowerCase();
  if (ext === ".wav") return "audio/wav";
  if (ext === ".m4a") return "audio/mp4";
  return "audio/mpeg";
}

async function evaluateAudioFile({
  filePath,
  originalFilename,
  sessionId,
  soeApiUrl = DEFAULT_SOE_URL,
  scoreCoeff = DEFAULT_SCORE_COEFF,
  timeoutMs = DEFAULT_TIMEOUT_MS
}) {
  if (!fs.existsSync(filePath)) {
    throw new Error("本地音频文件不存在");
  }

  const fileBuffer = await fs.promises.readFile(filePath);
  const ext = path.extname(filePath).toLowerCase() || path.extname(originalFilename || "").toLowerCase() || ".mp3";
  const uploadName = `audio${ext}`;

  const form = new FormData();
  form.append("file", new Blob([fileBuffer], { type: mimeForExt(uploadName) }), uploadName);
  form.append("RefText", "");
  form.append("ScoreCoeff", String(scoreCoeff));
  form.append("SessionId", String(sessionId || `sub_${Date.now()}`));

  const endpoint = `${soeApiUrl.replace(/\/+$/, "")}/v1/evaluate?view=story`;
  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (err) {
    throw new Error(`无法连接本地 AI 评分服务 (${soeApiUrl}): ${err.message}`);
  }

  let body;
  try {
    body = await response.json();
  } catch {
    throw new Error(`AI 评分服务返回非 JSON 响应 (HTTP ${response.status})`);
  }

  const resp = body && body.Response ? body.Response : null;
  if (!response.ok || !resp || resp.Status !== "Finished") {
    const errMsg =
      (resp && resp.Error && resp.Error.Message) ||
      (body && body.detail) ||
      `AI 评分失败 (HTTP ${response.status})`;
    throw new Error(String(errMsg));
  }

  const work = body.Work || {};
  const analysis = body.Analysis || {};
  const parsedTotal = Number(work.score);
  if (!Number.isFinite(parsedTotal)) {
    throw new Error("AI 评分服务返回缺少有效的总分字段 (Work.score)");
  }

  return {
    totalScore: parsedTotal,
    fyjzd: Number(work.fyjzd ?? 0),
    fylld: Number(work.fylld ?? 0),
    yydc: Number(work.yydc ?? 0),
    pronAccuracy: Number(resp.PronAccuracy ?? 0),
    pronFluency: Number(resp.PronFluency ?? 0),
    suggestedScore: Number(resp.SuggestedScore ?? 0),
    transcript: String(analysis.Transcript || ""),
    analysis,
    rawResponse: body
  };
}

module.exports = {
  isScoringReady,
  evaluateAudioFile
};
