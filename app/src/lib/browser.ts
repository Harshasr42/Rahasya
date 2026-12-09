"use client";
// Browser Supabase client (anon key only) + authenticated fetch. The household lives on this device.
import { apiUrl } from "./apiUrl";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

export const liveConfigured = () => Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
export const turnstileSiteKey = () => process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";

export function supabase(): SupabaseClient {
  if (!client) {
    client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: true, autoRefreshToken: true },
    });
  }
  return client;
}

export async function hasSession(): Promise<boolean> {
  const { data } = await supabase().auth.getSession();
  return Boolean(data.session);
}

/** Anonymous sign-in, protected by Turnstile (Supabase CAPTCHA). */
export async function signInAnonymously(captchaToken: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const { error } = await supabase().auth.signInAnonymously({ options: { captchaToken } });
  return error ? { ok: false, message: error.message } : { ok: true };
}

/** Authorization header for raw fetches to routes that accept but do not require sign-in. Empty when signed out. */
export async function bearer(): Promise<Record<string, string>> {
  if (!liveConfigured()) return {};
  const { data } = await supabase().auth.getSession();
  return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {};
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Fetch an API route with the caller's bearer token (CSRF-safe: not cookie auth). */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { data } = await supabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ApiError(401, "unauthenticated", "Sign-in required.");
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
  let res: Response;
  try {
    res = await fetch(apiUrl(path), { ...init, headers, cache: "no-store" });
  } catch {
    throw new ApiError(0, "network", "Network error.");
  }
  const body = (await res.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
  if (!res.ok) throw new ApiError(res.status, body?.error?.code ?? "error", body?.error?.message ?? "Request failed.");
  return body as T;
}
