// Admin session (Phase A2). The browser sends ADMIN_TOKEN once to POST /api/admin/session and forgets it; the server
// answers with an HttpOnly, Secure, SameSite=Strict cookie holding "expiry.HMAC(expiry)" keyed with ADMIN_TOKEN, valid
// 8 hours. Nothing secret is ever stored in the browser. Every admin route checks the cookie, the Origin and an IP limit.
import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { clientIp, hitIp, memoryHitIp, originAllowed, type ApiError } from "./server";

export const ADMIN_COOKIE = "rahasya_admin";
export const ADMIN_TTL_MS = 8 * 3_600_000;

const digest = (s: string) => createHash("sha256").update(s, "utf8").digest();
/** Constant-time comparison of two secrets of any length (compared as SHA-256 digests). */
export const safeEqual = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

const mac = (secret: string, exp: number) => createHmac("sha256", secret).update(`rahasya-admin:${exp}`).digest("hex");
export const signSession = (secret: string, exp: number) => `${exp}.${mac(secret, exp)}`;

export function verifySession(secret: string | undefined, value: string | null | undefined, now = Date.now()): boolean {
  if (!secret || secret.length < 16 || !value) return false;
  const m = /^(\d{13})\.([0-9a-f]{64})$/.exec(value);
  if (!m) return false;
  const exp = Number(m[1]);
  if (!(exp > now) || exp > now + ADMIN_TTL_MS) return false;
  return safeEqual(m[2], mac(secret, exp));
}

export const sessionCookie = (value: string, maxAgeS: number) => `${ADMIN_COOKIE}=${value}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAgeS}`;

export function readCookie(req: Request, name = ADMIN_COOKIE): string | null {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

export async function adminIpAllowed(req: Request, bucket: string, perMinute: number): Promise<boolean> {
  try {
    return await hitIp(clientIp(req), bucket, 60, perMinute);
  } catch {
    return memoryHitIp(clientIp(req), bucket, 60, perMinute);
  }
}

/** Origin, IP limit, then the signed cookie. */
export async function requireAdmin(req: Request): Promise<ApiError | null> {
  if (!originAllowed(req)) return { status: 403, code: "bad_origin", message: "Cross-origin request rejected." };
  if (!(await adminIpAllowed(req, "admin_ip", 30))) return { status: 429, code: "rate_limited", message: "Too many requests." };
  if (!process.env.ADMIN_TOKEN) return { status: 503, code: "not_configured", message: "Admin is not configured." };
  return verifySession(process.env.ADMIN_TOKEN, readCookie(req)) ? null : { status: 401, code: "unauthenticated", message: "Admin sign-in required." };
}
