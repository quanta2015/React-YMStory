"use strict";

const SPLIT_RE = /[,，、;；|\n]+/;

const CN_DIGITS = {
  零: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9
};

function chineseToNumber(text) {
  const s = String(text || "").trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) return Number(s);
  if (s === "十") return 10;
  if (s.includes("十")) {
    const [left, right] = s.split("十");
    const tens = left ? CN_DIGITS[left] : 1;
    const ones = right ? CN_DIGITS[right] : 0;
    if (tens === undefined || ones === undefined) return null;
    return tens * 10 + ones;
  }
  if (s.length === 1 && CN_DIGITS[s] !== undefined) {
    return CN_DIGITS[s];
  }
  return null;
}

function numberToChinese(value) {
  const n = Number(value);
  const map = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
  if (!Number.isInteger(n) || n <= 0) return String(value);
  if (n < 10) return map[n];
  if (n === 10) return "十";
  if (n < 20) return `十${map[n % 10]}`;
  if (n % 10 === 0) return `${map[Math.floor(n / 10)]}十`;
  return `${map[Math.floor(n / 10)]}十${map[n % 10]}`;
}

function parseGrade(raw) {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  if (!text) return null;
  const cleaned = text.replace(/年级$/u, "").trim();
  const n = chineseToNumber(cleaned);
  return Number.isInteger(n) && n >= 1 && n <= 12 ? n : null;
}

function parseClassNo(raw) {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  if (!text) return null;
  const cleaned = text.replace(/班$/u, "").replace(/^\(/, "").replace(/\)$/, "").trim();
  const n = chineseToNumber(cleaned);
  return Number.isInteger(n) && n >= 1 && n <= 99 ? n : null;
}

function formatClassKey(grade, classNo) {
  return `${Number(grade)}-${Number(classNo)}`;
}

function classKeyToLabel(classKey) {
  const match = String(classKey || "").trim().match(/^(\d{1,2})-(\d{1,2})$/);
  if (!match) return String(classKey || "").trim();
  const grade = Number(match[1]);
  const classNo = Number(match[2]);
  return `${numberToChinese(grade)}年级${numberToChinese(classNo)}班`;
}

function parseSingleClassToken(token) {
  const text = String(token || "").trim();
  if (!text) return null;

  // Format: "3-1" or "3_1" or "3.1"
  const dashMatch = text.match(/^(\d{1,2})[-_.／/](\d{1,2})$/);
  if (dashMatch) {
    const grade = Number(dashMatch[1]);
    const classNo = Number(dashMatch[2]);
    if (grade >= 1 && grade <= 12 && classNo >= 1 && classNo <= 99) {
      const classKey = formatClassKey(grade, classNo);
      return { grade, classNo, classKey, className: classKeyToLabel(classKey) };
    }
  }

  // Format: "三年级二班", "4年级3班", "三年级(1)班"
  const cnMatch = text.match(/^([一二两三四五六七八九十\d]+)年级[（(]?([一二两三四五六七八九十\d]+)[）)]?班?$/u);
  if (cnMatch) {
    const grade = parseGrade(cnMatch[1]);
    const classNo = parseClassNo(cnMatch[2]);
    if (grade && classNo) {
      const classKey = formatClassKey(grade, classNo);
      return { grade, classNo, classKey, className: classKeyToLabel(classKey) };
    }
  }

  return null;
}

function parseTeacherClassesDetailed(raw, fallbackGrade = null, fallbackClassNo = null) {
  const tokens = [];
  if (Array.isArray(raw)) {
    raw.forEach((item) => {
      if (item && typeof item === "object") {
        const g = parseGrade(item.grade ?? item.grade_no ?? item.gradeNo);
        const c = parseClassNo(item.class_no ?? item.classNo ?? item.class);
        if (g && c) tokens.push(formatClassKey(g, c));
        else tokens.push(JSON.stringify(item));
      } else if (item !== null && item !== undefined) {
        tokens.push(String(item));
      }
    });
  } else if (raw !== null && raw !== undefined && String(raw).trim() !== "") {
    const text = String(raw).trim();
    if (text.startsWith("[") && text.endsWith("]")) {
      try {
        const arr = JSON.parse(text);
        if (Array.isArray(arr)) {
          return parseTeacherClassesDetailed(arr, fallbackGrade, fallbackClassNo);
        }
      } catch {
        // Fall through to split parsing
      }
    }
    // If fallbackGrade is present and raw is a bare class number (e.g. "2" or "2班"), combine them
    if (fallbackGrade !== null && !text.includes("年级") && !/[-_.／/]/.test(text) && !SPLIT_RE.test(text)) {
      const g = parseGrade(fallbackGrade);
      const c = parseClassNo(text);
      if (g && c) {
        tokens.push(formatClassKey(g, c));
      } else {
        tokens.push(text);
      }
    } else {
      text.split(SPLIT_RE).forEach((part) => {
        if (part.trim()) tokens.push(part.trim());
      });
    }
  } else if (fallbackGrade !== null && fallbackClassNo !== null) {
    const g = parseGrade(fallbackGrade);
    const c = parseClassNo(fallbackClassNo);
    if (g && c) tokens.push(formatClassKey(g, c));
    else tokens.push(`${fallbackGrade}-${fallbackClassNo}`);
  }

  const seen = new Set();
  const classes = [];
  const invalidTokens = [];
  for (const token of tokens) {
    const parsed = parseSingleClassToken(token);
    if (!parsed) {
      invalidTokens.push(token);
    } else if (!seen.has(parsed.classKey)) {
      seen.add(parsed.classKey);
      classes.push(parsed);
    }
  }
  return { classes, invalidTokens };
}

function parseTeacherClasses(raw, fallbackGrade = null, fallbackClassNo = null) {
  return parseTeacherClassesDetailed(raw, fallbackGrade, fallbackClassNo).classes;
}

module.exports = {
  chineseToNumber,
  numberToChinese,
  parseGrade,
  parseClassNo,
  formatClassKey,
  classKeyToLabel,
  parseSingleClassToken,
  parseTeacherClasses,
  parseTeacherClassesDetailed
};
