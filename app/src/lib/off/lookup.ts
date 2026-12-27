// Barcode lookup orchestration: cache → dedupe → OFF v3.6 → strict mapper. Pure (deps injected) so it is testable;
// server wiring is in ./index.ts. Only `ok` / `incomplete` / `not_found` results are cached — failures never are,
// and a failure is never reported as a successful check.
import { dedupe, offGet, type OffConfig, type OffDeps, type OffFailure } from "./client";
import type { ProductCandidate } from "@/contracts/candidate";
import { mapOffIdentity } from "./identity";
import { isNotFoundV36, mapProductV36, OFF_API_VERSION, type OffMapped } from "./mapper";

/** `identity` is the product's IDENTITY alone: present even when the nutrition could not be mapped. null = the record
 *  carried too little to describe a product; undefined = cached before identity was recorded (derive from `data`). */
export type BarcodeLookup =
  | { kind: "ok"; data: OffMapped; cached: boolean; identity?: ProductCandidate | null }
  | { kind: "incomplete"; reason: "no_packaging_nutrition" | "missing_essentials"; data: OffMapped | null; cached: boolean; identity?: ProductCandidate | null }
  | { kind: "unrecognised_schema"; identity: ProductCandidate | null }
  /** OFF answered with a DIFFERENT product code than the one asked for. Never treated as a match; never cached. */
  | { kind: "code_mismatch"; returned: string }
  | OffFailure;

export type Cacheable = Extract<BarcodeLookup, { kind: "ok" | "incomplete" | "not_found" }>;

export interface LookupCache {
  get(key: string): Promise<Cacheable | undefined>;
  /** An expired product entry, used only when the refresh failed; it keeps its original fetched date. */
  getStale?(key: string): Promise<Cacheable | undefined>;
  set(key: string, value: Cacheable, retrievedAt: string | null): Promise<void>;
}

export const PRODUCT_FIELDS =
  "code,product_name,brands,quantity,product_quantity,product_quantity_unit,serving_size,nutrition,categories_tags,countries_tags,last_modified_t,ingredients_text,allergens_tags,traces_tags,schema_version,product_type,image_front_small_url";

export const validBarcode = (code: string) => /^\d{8,14}$/.test(code);

/** One v3.6 product body → the lookup result. Shared with the bulk import (./importRow.ts), so both apply the same rules. */
export function readOffBody(body: unknown, code: string, retrievedAt: string): Extract<BarcodeLookup, { kind: "ok" | "incomplete" | "unrecognised_schema" | "code_mismatch" }> {
  const idn = mapOffIdentity(body, code, retrievedAt);
  if (idn.kind === "code_mismatch") return { kind: "code_mismatch", returned: idn.returned };
  const identity = idn.kind === "ok" ? idn.candidate : null;
  const m = mapProductV36(body, retrievedAt);
  if (m.kind === "unrecognised_schema") return { kind: "unrecognised_schema", identity };
  return m.kind === "ok" ? { kind: "ok", data: m.data, cached: false, identity } : { kind: "incomplete", reason: m.reason, data: m.data, cached: false, identity };
}

export function createBarcodeLookup(config: () => Partial<OffConfig>, deps: OffDeps, cache: LookupCache) {
  const once = dedupe<BarcodeLookup>();
  return async function lookupBarcode(code: string): Promise<BarcodeLookup> {
    if (!validBarcode(code)) return { kind: "not_found" };
    const key = code.length === 12 ? `0${code}` : code; // OFF stores a 12-digit UPC-A as 13 digits, and so does the import
    const hit = await cache.get(key).catch(() => undefined);
    if (hit) return hit.kind === "not_found" ? hit : { ...hit, cached: true };
    return once(code, async () => {
      const r = await offGet(config(), `/api/${OFF_API_VERSION}/product/${code}?fields=${PRODUCT_FIELDS}`, "product", deps);
      // Observed: v3.6 answers an unknown code with HTTP 404 + {status:"failure", result.id:"product_not_found"}.
      if (r.kind === "not_found" || (r.kind === "ok" && isNotFoundV36(r.body))) {
        await cache.set(key, { kind: "not_found" }, null).catch(() => undefined);
        return { kind: "not_found" };
      }
      if (r.kind !== "ok") {
        // Refresh failed: an expired record is still better than nothing, labelled with the date it was fetched.
        const stale = await cache.getStale?.(key).catch(() => undefined);
        return stale && stale.kind !== "not_found" ? { ...stale, cached: true } : r;
      }
      const out = readOffBody(r.body, code, r.retrievedAt);
      if (out.kind === "code_mismatch" || out.kind === "unrecognised_schema") return out;
      await cache.set(key, out, r.retrievedAt).catch(() => undefined);
      return out;
    });
  };
}
