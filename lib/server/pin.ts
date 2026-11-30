import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { pinPepper } from "@/lib/server/config";

const scrypt = promisify(scryptCb) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;
const KEY_LENGTH = 32;

export const USERNAME_RE = /^[A-Za-z0-9_.-]{3,20}$/;
export const PIN_RE = /^\d{4}$/;

export function usernameKey(username: string): string {
  return username.trim().toLowerCase();
}

/**
 * Hash a PIN with a per-user salt and a server-side pepper. With only 10,000
 * possible PINs, the pepper is what stops a leaked table from being cracked
 * offline: without the server secret the hashes are useless.
 */
export async function hashPin(pin: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(`${pin}:${pinPepper()}`, salt, KEY_LENGTH);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPin(pin: string, stored: string): Promise<boolean> {
  const [scheme, saltB64, keyB64] = stored.split("$");
  if (scheme !== "scrypt" || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, "base64");
  const actual = await scrypt(`${pin}:${pinPepper()}`, Buffer.from(saltB64, "base64"), expected.length || KEY_LENGTH);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Spend the same time as a real check, so unknown usernames aren't faster to reject. */
export async function dummyVerify(): Promise<void> {
  await scrypt(`0000:${pinPepper()}`, Buffer.alloc(16), KEY_LENGTH);
}
