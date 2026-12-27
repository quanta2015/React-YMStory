"use strict";

const crypto = require("crypto");
const { promisify } = require("util");

const scryptAsync = promisify(crypto.scrypt);
const KEY_LEN = 64;

async function hashPassword(plain) {
  const text = String(plain ?? "");
  if (!text) {
    throw new Error("Password cannot be empty");
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = await scryptAsync(text, salt, KEY_LEN);
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

async function verifyPassword(plain, stored) {
  if (!plain || !stored || typeof stored !== "string") return false;
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hexHash] = parts;
  const expected = Buffer.from(hexHash, "hex");
  const derived = await scryptAsync(String(plain), salt, expected.length);
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

module.exports = {
  hashPassword,
  verifyPassword
};
