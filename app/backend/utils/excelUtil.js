"use strict";

const XLSX = require("xlsx");

function makeCanonical(text) {
  return String(text || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_*（）()【】[\]：:]/g, "");
}

function findHeaderMapping(headerRow, aliasMap) {
  const mapping = {};
  const canonicalAliases = {};
  for (const [field, aliases] of Object.entries(aliasMap)) {
    canonicalAliases[field] = aliases.map(makeCanonical);
  }
  (Array.isArray(headerRow) ? headerRow : []).forEach((cell, idx) => {
    const canonical = makeCanonical(cell);
    if (!canonical) return;
    for (const [field, aliases] of Object.entries(canonicalAliases)) {
      if (mapping[field] === undefined && aliases.includes(canonical)) {
        mapping[field] = idx;
      }
    }
  });
  return mapping;
}

function readMappedCell(row, mapping, field) {
  const idx = mapping[field];
  if (idx === undefined || !Array.isArray(row)) return "";
  const val = row[idx];
  if (val === null || val === undefined) return "";
  return String(val).trim();
}

function readWorkbookRows(buffer) {
  try {
    const workbook = XLSX.read(buffer, { type: "buffer" });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) return [];
    const sheet = workbook.Sheets[firstSheetName];
    return XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
  } catch {
    const err = new Error("Excel 文件损坏或格式不受支持，请上传标准 .xlsx/.xls 文件");
    err.statusCode = 400;
    throw err;
  }
}

function buildWorkbookBuffer(sheetName, headers, rows) {
  const data = [headers, ...(Array.isArray(rows) ? rows : [])];
  const worksheet = XLSX.utils.aoa_to_sheet(data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
}

module.exports = {
  makeCanonical,
  findHeaderMapping,
  readMappedCell,
  readWorkbookRows,
  buildWorkbookBuffer
};
