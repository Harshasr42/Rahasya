import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { expiryFrom, hashToken, isTokenShape, linkState, newToken, tableMissing } from "./shareTokens";

describe("share tokens", () => {
  it("32 random bytes, base64url, never repeated", () => {
    const a = newToken();
    expect(isTokenShape(a)).toBe(true);
    expect(Buffer.from(a, "base64url")).toHaveLength(32);
    expect(new Set(Array.from({ length: 200 }, newToken)).size).toBe(200);
  });
  it("stored form is the SHA-256 hex, not the token", () => {
    const t = newToken();
    expect(hashToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(t)).not.toContain(t);
    expect(hashToken(t)).toBe(hashToken(t));
  });
  it("rejects malformed tokens before any lookup", () => {
    for (const bad of ["", "abc", "a".repeat(44), "a".repeat(42) + "=", "../../etc/passwd" + "a".repeat(30)]) expect(isTokenShape(bad)).toBe(false);
  });
  it("expired, revoked and unknown all read as gone", () => {
    const now = new Date("2026-12-06T10:00:00Z");
    expect(linkState({ expires_at: expiryFrom(now).toISOString(), revoked_at: null }, now)).toBe("ok");
    expect(linkState({ expires_at: "2026-12-06T09:59:59Z", revoked_at: null }, now)).toBe("gone");
    expect(linkState({ expires_at: expiryFrom(now).toISOString(), revoked_at: "2026-12-06T09:00:00Z" }, now)).toBe("gone");
    expect(linkState(null, now)).toBe("gone");
  });
  it("detects the not-yet-migrated table", () => {
    expect(tableMissing({ code: "PGRST205", message: "Could not find the table 'public.share_links' in the schema cache" })).toBe(true);
    expect(tableMissing({ code: "23505", message: "duplicate" })).toBe(false);
  });
});
