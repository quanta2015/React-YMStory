"use strict";

const MAX_FAILURES = 5;
const LOCK_DURATION_MS = 60 * 1000;

const attempts = new Map();

function normalizeKey(username) {
  return String(username || "").trim().toLowerCase();
}

function checkLoginLock(username) {
  const key = normalizeKey(username);
  if (!key) return { locked: false };
  const record = attempts.get(key);
  if (!record) return { locked: false };
  const now = Date.now();
  if (record.lockedUntil && record.lockedUntil > now) {
    return {
      locked: true,
      retryAfterSec: Math.ceil((record.lockedUntil - now) / 1000)
    };
  }
  if (record.lockedUntil && record.lockedUntil <= now) {
    attempts.delete(key);
  }
  return { locked: false };
}

function recordLoginFailure(username) {
  const key = normalizeKey(username);
  if (!key) return;
  const now = Date.now();
  const prev = attempts.get(key) || { count: 0, lockedUntil: 0 };
  const count = prev.count + 1;
  const lockedUntil = count >= MAX_FAILURES ? now + LOCK_DURATION_MS : 0;
  attempts.set(key, { count, lockedUntil });
}

function clearLoginFailures(username) {
  const key = normalizeKey(username);
  if (key) attempts.delete(key);
}

function resetAllLocks() {
  attempts.clear();
}

module.exports = {
  checkLoginLock,
  recordLoginFailure,
  clearLoginFailures,
  resetAllLocks
};
