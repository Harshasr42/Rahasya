// CORS for the Android app, on the hosted backend only. scripts/build-mobile.mjs leaves this file out of its copy
// (a static export has no Proxy); the original stays.
import { NextResponse, type NextRequest } from "next/server";
import { corsHeaders } from "@/lib/cors";

export function proxy(req: NextRequest) {
  const headers = corsHeaders(req.headers.get("origin"));
  if (headers && req.method === "OPTIONS") return new NextResponse(null, { status: 204, headers });
  const res = NextResponse.next();
  for (const [k, v] of Object.entries(headers ?? {})) res.headers.set(k, v);
  return res;
}

export const config = { matcher: "/api/:path*" };
