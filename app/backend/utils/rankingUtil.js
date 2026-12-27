"use strict";

/**
 * Standard competition ranking (1, 2, 2, 4) for completed submissions.
 * Non-completed rows receive class_rank: null and are placed after ranked rows.
 */
function addCompetitionRank(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const completed = [];
  const others = [];

  for (const row of list) {
    if (row.status === "completed" && row.total_score !== null && row.total_score !== undefined && Number.isFinite(Number(row.total_score))) {
      completed.push(row);
    } else {
      others.push({ ...row, class_rank: null });
    }
  }

  completed.sort((a, b) => {
    const diff = Number(b.total_score) - Number(a.total_score);
    if (diff !== 0) return diff;
    return String(a.username || a.id || "").localeCompare(String(b.username || b.id || ""), "zh-Hans-CN");
  });

  let prevScore = null;
  let prevRank = 0;
  const ranked = completed.map((row, index) => {
    const score = Number(Number(row.total_score).toFixed(2));
    const rank = prevScore !== null && score === prevScore ? prevRank : index + 1;
    prevScore = score;
    prevRank = rank;
    return { ...row, total_score: score, class_rank: rank };
  });

  return [...ranked, ...others];
}

module.exports = {
  addCompetitionRank
};
