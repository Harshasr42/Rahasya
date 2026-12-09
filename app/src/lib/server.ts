// Server route helpers — doc 05 §5 (errors, no-store, auth), doc 06 §2 (CSRF: Authorization header + Origin check).
import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { APP_ORIGIN } from "./cors";

export type ApiError = { status: number; code: string; message: string };

const NO_STORE = { "Cache-Control": "no-store", "Content-Type": "application/json" };

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE });
}

export function fail(status: number, code: string, message: string): Response {
  return json({ error: { code, message }, requestId: randomUUID() }, status);
}

export function supabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

/** A Supabase client acting AS the caller (RLS applies). Never the service role. */
function userClient(token: string): SupabaseClient {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Service-role client: ONLY for (a) the per-IP / shared rate limits, (b) the external product cache table (public
 * community data, no user data) and (c) share links (0004: bill facts only, owner checked in the route). RLS does not
 * apply, so it must never read household data.
 */
export function serviceClient(): SupabaseClient | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function clientIp(req: Request): string | null {
  const xf = req.headers.get("x-forwarded-for");
  return xf ? xf.split(",")[0].trim().slice(0, 64) : null;
}

export interface Caller {
  db: SupabaseClient;
  userId: string;
  householdId: string;
}

/** Origin check on state-changing requests (TC-SEC-18). */
export function originAllowed(req: Request): boolean {
  if (req.method === "GET" || req.method === "HEAD") return true;
  const origin = req.headers.get("origin");
  if (!origin) return true; // non-browser clients still need the bearer token
  if (origin === APP_ORIGIN) return true; // the Android app (src/proxy.ts answers its preflight)
  try {
    return new URL(origin).host === new URL(req.url).host || new URL(origin).host === req.headers.get("host");
  } catch {
    return false;
  }
}

/** Authenticate via the bearer token; derive the household from auth.uid() — never from the body (TC-SEC-04). */
export async function requireCaller(req: Request): Promise<Caller | ApiError> {
  if (!supabaseConfigured()) return { status: 503, code: "not_configured", message: "The database is not configured." };
  if (!originAllowed(req)) return { status: 403, code: "bad_origin", message: "Cross-origin request rejected." };
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return { status: 401, code: "unauthenticated", message: "Sign-in required." };
  const db = userClient(token);
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return { status: 401, code: "unauthenticated", message: "Sign-in required." };
  const userId = data.user.id;
  const found = await db.from("households").select("id").eq("owner_id", userId).maybeSingle();
  if (found.error) return { status: 500, code: "db_error", message: "Could not load your household." };
  if (found.data) return { db, userId, householdId: found.data.id as string };
  const created = await db.from("households").insert({ owner_id: userId }).select("id").single();
  if (created.error || !created.data) return { status: 500, code: "db_error", message: "Could not create your household." };
  return { db, userId, householdId: created.data.id as string };
}

/** The caller when the request carries a valid sign-in, else null. For routes that degrade instead of refusing. */
export async function optionalCaller(req: Request): Promise<Caller | null> {
  const c = await requireCaller(req);
  return isError(c) ? null : c;
}

/** Spend one unit of the household's daily AI quota (the same atomic counter label reading uses). */
export async function spendAiQuota(c: Caller): Promise<"ok" | "exhausted" | "unavailable"> {
  const q = await c.db.rpc("use_ai_quota", { h: c.householdId });
  return q.error ? "unavailable" : q.data === true ? "ok" : "exhausted";
}

export const isError = (x: unknown): x is ApiError => typeof x === "object" && x !== null && "status" in x && "code" in x;

/** Per-user persistent rate limit (doc 05 §5). */
export async function hit(c: Caller, bucket: string, windowSeconds: number, max: number): Promise<boolean> {
  const { data, error } = await c.db.rpc("fn_hit", { p_bucket: bucket, p_window_seconds: windowSeconds, p_max: max });
  if (error) throw new Error("rate_limit_unavailable");
  return data === true;
}

/** Per-IP persistent rate limit (TC-SEC-12). Fails closed if not configured. */
export async function hitIp(ip: string | null, bucket: string, windowSeconds: number, max: number): Promise<boolean> {
  const svc = serviceClient();
  if (!svc) throw new Error("rate_limit_unavailable");
  const { data, error } = await svc.rpc("fn_hit_ip", { p_ip: ip ?? "unknown", p_bucket: bucket, p_window_seconds: windowSeconds, p_max: max });
  if (error) throw new Error("rate_limit_unavailable");
  return data === true;
}

export async function readJson<T>(req: Request, max = 64 * 1024): Promise<T | null> {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > max) return null;
  const text = await req.text();
  if (text.length > max) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/** Wrap a route: auth + per-user rate limit + typed error handling (never leaks stack traces). */
export function route<C = unknown>(bucket: string, perMinute: number, handler: (req: Request, c: Caller, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    const caller = await requireCaller(req);
    if (isError(caller)) return fail(caller.status, caller.code, caller.message);
    try {
      if (!(await hit(caller, bucket, 60, perMinute))) return fail(429, "rate_limited", "Too many requests. Please wait a minute.");
      return await handler(req, caller, ctx);
    } catch (e) {
      console.error(JSON.stringify({ route: bucket, error: e instanceof Error ? e.message.slice(0, 120) : "unknown" }));
      return fail(500, "server_error", "Something went wrong. Please try again.");
    }
  };
}

/** Anon-key client for public, non-household data (the catalogue is public-read under RLS). */
export function anonClient(): SupabaseClient | null {
  if (!supabaseConfigured()) return null;
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Public route (no sign-in): only for public data (catalogue, Open Food Facts lookups). Per-IP persistent rate limit,
 * fails closed when the limiter is unavailable; no-store; typed errors; never logs request bodies.
 */
/**
 * Per-instance fallback limiter, used only when the shared limiter cannot be reached (e.g. the service key or the
 * fn_hit_ip migration is missing on a host). Root cause of on-stage scan failures: the public routes used to fail
 * closed here, so EVERY barcode lookup answered 503. Public data only; the bucket stays bounded per IP and minute.
 */
const memHits = new Map<string, { n: number; reset: number }>();
export function memoryHitIp(ip: string | null, bucket: string, windowSeconds: number, max: number, now = Date.now()): boolean {
  if (memHits.size > 5000) for (const [k, v] of memHits) if (v.reset <= now) memHits.delete(k);
  const key = `${bucket}|${ip ?? "unknown"}`;
  const cur = memHits.get(key);
  if (!cur || cur.reset <= now) {
    memHits.set(key, { n: 1, reset: now + windowSeconds * 1000 });
    return true;
  }
  cur.n++;
  return cur.n <= max;
}

export function publicRoute<C = unknown>(bucket: string, perMinute: number, handler: (req: Request, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    let allowed: boolean;
    try {
      allowed = await hitIp(clientIp(req), bucket, 60, perMinute);
    } catch {
      console.error(JSON.stringify({ route: bucket, error: "limiter_fallback_memory" }));
      allowed = memoryHitIp(clientIp(req), bucket, 60, perMinute);
    }
    if (!allowed) return fail(429, "rate_limited", "Too many requests. Please wait a minute.");
    try {
      return await handler(req, ctx);
    } catch (e) {
      console.error(JSON.stringify({ route: bucket, error: e instanceof Error ? e.message.slice(0, 120) : "unknown" }));
      return fail(500, "server_error", "Something went wrong. Please try again.");
    }
  };
}
