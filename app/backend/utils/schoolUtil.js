"use strict";
const aliases = new Map([
  ["杭州市余杭区云会小学双陈校区", "云会小学双陈校区"],
  ["杭州市余杭区云会小学西山校区", "云会小学西山校区"]
]);
function normalizeSchoolName(value) {
  const name = String(value || "").trim();
  return aliases.get(name.replace(/[\s\u3000]+/g, "")) || name || "默认学校";
}
module.exports = { normalizeSchoolName };
