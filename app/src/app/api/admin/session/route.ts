// POST /api/admin/session {token} → sets the admin cookie (8 h). DELETE → clears it. Per-IP limit 5/min, Origin checked,
// constant-time comparison. The token is never logged, echoed or stored anywhere but the server's environment.
import { fail, json, originAllowed, readJson } from "@/lib/server";
import { ADMIN_TTL_MS, adminIpAllowed, safeEqual, sessionCookie, signSession } from "@/lib/adminAuth";

export async function POST(req: Request): Promise<Response> {
  if (!originAllowed(req)) return fail(403, "bad_origin", "Cross-origin request rejected.");
  if (!(await adminIpAllowed(req, "admin_session_ip", 5))) return fail(429, "rate_limited", "Too many attempts. Please wait a minute.");
  const secret = process.env.ADMIN_TOKEN;
  if (!secret || secret.length < 16) return fail(503, "not_configured", "Admin is not configured.");
  const body = await readJson<{ token?: unknown }>(req, 1024);
  const token = typeof body?.token === "string" ? body.token : "";
  if (!token || !safeEqual(token, secret)) return fail(401, "unauthenticated", "Wrong admin token.");
  const exp = Date.now() + ADMIN_TTL_MS;
  const res = json({ ok: true, expiresAt: new Date(exp).toISOString() });
  res.headers.set("Set-Cookie", sessionCookie(signSession(secret, exp), ADMIN_TTL_MS / 1000));
  return res;
}

export async function DELETE(req: Request): Promise<Response> {
  if (!originAllowed(req)) return fail(403, "bad_origin", "Cross-origin request rejected.");
  const res = json({ ok: true });
  res.headers.set("Set-Cookie", sessionCookie("", 0));
  return res;
}
