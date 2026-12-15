import { connection } from "next/server";

export async function GET() {
  await connection(); // opt out of prerendering so the timestamp is per request
  return Response.json({ ok: true, version: process.env.npm_package_version ?? "0.1.0", timestamp: new Date().toISOString() });
}
