import { PIN_RE, USERNAME_RE } from "@/lib/server/pin";
import { ValidationError } from "@/lib/company-record";

/**
 * Wrong-PIN schedule: the first wrong PIN is free; after that every wrong PIN
 * makes the account wait before the next try, and the wait doubles each time:
 * 2nd wrong → 1 min, 3rd → 2 min, 4th → 4 min, 5th → 8 min … up to 24 hours.
 * A correct PIN resets it. Enforced in the database (begin_login_attempt).
 */
export const LOGIN_BACKOFF = {
  freeAttempts: 1,
  baseSeconds: 60,
  maxSeconds: 24 * 60 * 60,
} as const;

/** Wait (seconds) after the given number of wrong PINs in a row. */
export function waitAfter(failures: number): number {
  const { freeAttempts, baseSeconds, maxSeconds } = LOGIN_BACKOFF;
  if (failures <= freeAttempts) return 0;
  return Math.min(maxSeconds, baseSeconds * 2 ** Math.min(failures - freeAttempts - 1, 40));
}

// The most commonly chosen 4-digit PINs: refused at sign-up because they are guessed first.
const COMMON_PINS = new Set([
  "1234", "0000", "1111", "1212", "7777", "1004", "2000", "4444", "2222", "6969",
  "9999", "3333", "5555", "6666", "1122", "1313", "8888", "4321", "2001", "1010",
  "0123", "1230", "2580", "0987", "9876",
]);

export function parseCredentials(body: Record<string, unknown>, forSignup: boolean): { username: string; pin: string } {
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const pin = typeof body.pin === "string" ? body.pin.trim() : "";
  if (!USERNAME_RE.test(username)) {
    throw new ValidationError("Usernames are 3–20 characters: letters, numbers, dots, dashes or underscores");
  }
  if (!PIN_RE.test(pin)) throw new ValidationError("The PIN must be exactly 4 digits");
  if (forSignup && COMMON_PINS.has(pin)) throw new ValidationError("That PIN is too easy to guess. Pick a less common one");
  return { username, pin };
}

/** Seconds until an ISO time (at least 1 while it's in the future). */
export function secondsUntil(iso: string | null): number {
  if (!iso) return 0;
  const ms = Date.parse(iso) - Date.now();
  return ms > 0 ? Math.max(1, Math.ceil(ms / 1000)) : 0;
}

/** "45 sec", "2 min", "1 hr 4 min", "24 hours". */
export function formatWait(seconds: number): string {
  if (seconds < 60) return `${seconds} sec`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  if (minutes % 60 === 0) return minutes === 60 ? "1 hour" : `${minutes / 60} hours`;
  return `${Math.floor(minutes / 60)} hr ${minutes % 60} min`;
}
