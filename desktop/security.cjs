"use strict";
const crypto = require("node:crypto");
const { promisify } = require("node:util");
const derive = promisify(crypto.scrypt);
class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new AppError(status, message);
};
function passwordPolicy(value) {
  if (typeof value !== "string" || value.length < 12 || value.length > 256)
    fail(400, "La contraseña debe tener entre 12 y 256 caracteres.");
}
async function passwordHash(value) {
  passwordPolicy(value);
  const salt = crypto.randomBytes(16);
  const hash = await derive(value, salt, 32, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
  return (
    "scrypt$32768$8$1$" +
    salt.toString("base64") +
    "$" +
    hash.toString("base64")
  );
}
async function passwordVerify(value, encoded) {
  if (typeof value !== "string" || value.length > 256) return false;
  const parts = String(encoded).split("$");
  if (
    parts.length !== 6 ||
    parts[0] !== "scrypt" ||
    parts[1] !== "32768" ||
    parts[2] !== "8" ||
    parts[3] !== "1"
  )
    return false;
  const expected = Buffer.from(parts[5], "base64");
  const actual = await derive(value, Buffer.from(parts[4], "base64"), 32, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
  return (
    expected.length === actual.length &&
    crypto.timingSafeEqual(actual, expected)
  );
}
function encrypt(key, data, aad = "") {
  const iv = crypto.randomBytes(12),
    cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(aad));
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}
function decrypt(key, value, aad = "") {
  const data = Buffer.from(value);
  if (data.length < 28) fail(422, "Archivo cifrado incompleto.");
  try {
    const d = crypto.createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
    d.setAAD(Buffer.from(aad));
    d.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([d.update(data.subarray(28)), d.final()]);
  } catch {
    fail(422, "No se pudo verificar o descifrar la información.");
  }
}
async function backupKey(password, salt) {
  passwordPolicy(password);
  return derive(password, salt, 32, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
}
module.exports = {
  AppError,
  fail,
  passwordPolicy,
  passwordHash,
  passwordVerify,
  encrypt,
  decrypt,
  backupKey,
};
