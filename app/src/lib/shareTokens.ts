import "server-only";
// Secure share links (migration 0004): a 32-byte random token goes to the user ONCE; only its SHA-256 is stored.
// A link is readable until it expires or its owner revokes it. Unknown, expired and revoked look the same (404).
import { createHash, randomBytes } from "node:crypto";

export const TOKEN_BYTES = 32;
export const LINK_DAYS = 7;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/; // 32 bytes, base64url, no padding

export const newToken = () => randomBytes(TOKEN_BYTES).toString("base64url");
export const isTokenShape = (t: string) => TOKEN_RE.test(t);
export const hashToken = (t: string) => createHash("sha256").update(t, "utf8").digest("hex");
export const expiryFrom = (now: Date, days = LINK_DAYS) => new Date(now.getTime() + days * 86_400_000);

export type LinkState = "ok" | "gone";
export function linkState(row: { expires_at: string; revoked_at: string | null } | null, now: Date): LinkState {
  if (!row || row.revoked_at) return "gone";
  return new Date(row.expires_at).getTime() > now.getTime() ? "ok" : "gone";
}
/** PostgREST / Postgres "table does not exist": migration 0004 has not been applied. */
export const tableMissing = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42P01" || e.code === "PGRST205" || /share_links/.test(e.message ?? "") && /exist|schema cache/.test(e.message ?? ""));
