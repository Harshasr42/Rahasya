// Barcode lookup orchestration: cache → dedupe → OFF v3.6 → strict mapper. Pure (deps injected) so it is testable;
// server wiring is in ./index.ts. Only `ok` / `incomplete` / `not_found` results are cached — failures never are,
// and a failure is never reported as a successful check.
import { dedupe, offGet, type OffConfig, type OffDeps, type OffFailure } from "./client";
import { isNotFoundV36, mapProductV36, OFF_API_VERSION, type OffMapped } from "./mapper";

export type BarcodeLookup =
  | { kind: "ok"; data: OffMapped; cached: boolean }
  | { kind: "incomplete"; reason: "no_packaging_nutrition" | "missing_essentials"; data: OffMapped | null; cached: boolean }
  | { kind: "unrecognised_schema" }
  | OffFailure;

type Cacheable = Extract<BarcodeLookup, { kind: "ok" | "incomplete" | "not_found" }>;

export interface LookupCache {
  get(key: string): Promise<Cacheable | undefined>;
  set(key: string, value: Cacheable, retrievedAt: string | null): Promise<void>;
}

const PRODUCT_FIELDS =
  "code,product_name,brands,quantity,product_quantity,product_quantity_unit,serving_size,nutrition,categories_tags,countries_tags,last_modified_t,ingredients_text,allergens_tags,traces_tags,schema_version,product_type";

export const validBarcode = (code: string) => /^\d{8,14}$/.test(code);

export function createBarcodeLookup(config: () => Partial<OffConfig>, deps: OffDeps, cache: LookupCache) {
  const once = dedupe<BarcodeLookup>();
  return async function lookupBarcode(code: string): Promise<BarcodeLookup> {
    if (!validBarcode(code)) return { kind: "not_found" };
    const hit = await cache.get(code).catch(() => undefined);
    if (hit) return hit.kind === "not_found" ? hit : { ...hit, cached: true };
    return once(code, async () => {
      const r = await offGet(config(), `/api/${OFF_API_VERSION}/product/${code}?fields=${PRODUCT_FIELDS}`, "product", deps);
      // Observed: v3.6 answers an unknown code with HTTP 404 + {status:"failure", result.id:"product_not_found"}.
      if (r.kind === "not_found" || (r.kind === "ok" && isNotFoundV36(r.body))) {
        await cache.set(code, { kind: "not_found" }, null).catch(() => undefined);
        return { kind: "not_found" };
      }
      if (r.kind !== "ok") return r;
      const m = mapProductV36(r.body, r.retrievedAt);
      if (m.kind === "unrecognised_schema") return { kind: "unrecognised_schema" };
      const out: Cacheable = m.kind === "ok" ? { kind: "ok", data: m.data, cached: false } : { kind: "incomplete", reason: m.reason, data: m.data, cached: false };
      await cache.set(code, out, r.retrievedAt).catch(() => undefined);
      return out;
    });
  };
}
