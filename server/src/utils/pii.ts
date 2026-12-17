import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from "node:crypto";
import { env } from "../config/env.js";

/**
 * Personal identifiers (EGN, ID card / passport numbers) are never stored in
 * plain text:
 *  - `encryptPii` keeps a recoverable copy (AES-256-GCM, authenticated).
 *  - `blindIndex` is a keyed hash used for uniqueness checks and exact-match
 *    search, without being able to reverse it.
 *  - `lastDigits` is what the UI shows ("******1234").
 */

const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;

function encryptionKey(): Buffer {
  return Buffer.from(env().PII_ENCRYPTION_KEY, "hex");
}

export function encryptPii(plaintext: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${VERSION}:${Buffer.concat([iv, tag, ciphertext]).toString("base64")}`;
}

export function decryptPii(payload: string): string {
  const [version, encoded] = payload.split(":");
  if (version !== VERSION || !encoded) {
    throw new Error("Unsupported PII payload format");
  }
  const raw = Buffer.from(encoded, "base64");
  const iv = raw.subarray(0, IV_BYTES);
  const tag = raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const ciphertext = raw.subarray(IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString("utf8");
}

export function blindIndex(value: string): string {
  return createHmac("sha256", env().PII_HASH_KEY)
    .update(value.trim().toUpperCase())
    .digest("hex");
}

export function lastDigits(value: string, count = 4): string {
  return value.trim().slice(-count);
}

export function maskPii(last: string | undefined, totalLength = 10): string {
  if (!last) return "";
  return "•".repeat(Math.max(totalLength - last.length, 2)) + last;
}
