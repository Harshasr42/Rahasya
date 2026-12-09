// Admin cookie: HMAC-signed expiry keyed with ADMIN_TOKEN, 8 hours, constant-time checks; the secret never appears in it.
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { ADMIN_TTL_MS, safeEqual, sessionCookie, signSession, verifySession } = await import("./adminAuth");

const SECRET = "a-long-admin-token-for-tests-0123";
const NOW = 1_800_000_000_000;

describe("admin session", () => {
  it("a fresh session verifies; the cookie never contains the token", () => {
    const v = signSession(SECRET, NOW + ADMIN_TTL_MS);
    expect(verifySession(SECRET, v, NOW)).toBe(true);
    expect(v).not.toContain(SECRET);
    expect(sessionCookie(v, 28800)).toMatch(/HttpOnly; Secure; SameSite=Strict; Path=\/; Max-Age=28800/);
  });
  it("expires, and refuses an expiry further out than 8 hours", () => {
    expect(verifySession(SECRET, signSession(SECRET, NOW - 1), NOW)).toBe(false);
    expect(verifySession(SECRET, signSession(SECRET, NOW + ADMIN_TTL_MS + 60_000), NOW)).toBe(false);
  });
  it("a tampered expiry, another key, junk, or a short / missing secret all fail", () => {
    const v = signSession(SECRET, NOW + 1000);
    expect(verifySession(SECRET, v.replace(/^\d/, (d) => String((Number(d) + 1) % 10)), NOW)).toBe(false);
    expect(verifySession("another-long-admin-token-9999", v, NOW)).toBe(false);
    expect(verifySession(SECRET, "nonsense", NOW)).toBe(false);
    expect(verifySession("short", signSession("short", NOW + 1000), NOW)).toBe(false);
    expect(verifySession(undefined, v, NOW)).toBe(false);
  });
  it("safeEqual compares secrets of any length", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});
