// Open Food Facts → candidates. OFF is community data: the candidate says who the product might be, never that it is
// verified. The OFF lookup (cache, de-duplication, budgets, retries) is reused as it is.
import { ProductCandidateZ, type NutritionStatus, type ProductCandidate } from "@/contracts/candidate";
import type { BarcodeLookup } from "@/lib/off/lookup";
import { marketOf } from "@/nutrition/identity";
import type { SourceAdapter } from "../productDiscovery";
import type { Breaker } from "../breaker";
import { parsePack } from "../normalise";
import type { SourceHit } from "./types";

type Found = Extract<BarcodeLookup, { kind: "ok" | "incomplete" | "unrecognised_schema" }>;

/** The candidate for an OFF result: the identity mapped from the raw record, or (entries cached before identity was
 *  recorded) derived from the already-mapped product. Never invented from nutrition. */
export function offCandidate(l: Found): ProductCandidate | null {
  if (l.identity) return l.identity;
  if (l.kind === "unrecognised_schema" || !l.data) return null;
  const p = l.data.product;
  const pack = parsePack(p.netQty && p.netUnit ? `${p.netQty}${p.netUnit}` : p.variant);
  const parsed = ProductCandidateZ.safeParse({
    source: "open_food_facts",
    sourceId: p.barcode ?? "",
    sourceUrl: p.sourceRef ?? null,
    retrievedAt: p.retrievedAt ?? null,
    barcode: p.barcode,
    brand: p.brand?.trim() || null,
    name: p.name?.trim() || null,
    variant: null, // OFF has no variant field; `ProductInfo.variant` held the pack text
    packQty: pack.qty,
    packUnit: pack.unit,
    packCount: pack.count,
    packText: p.variant?.trim() || null,
    manufacturer: null,
    market: marketOf(l.data.countriesTags),
    countriesTags: l.data.countriesTags.slice(0, 60),
    categoryTags: (p.categoryTags ?? []).slice(0, 60),
    imageUrl: null,
    isSample: false,
    evidence: "community",
  });
  return parsed.success ? parsed.data : null;
}

export function offNutrition(l: Found): NutritionStatus {
  if (l.kind === "unrecognised_schema") return "unreadable";
  if (l.kind === "ok") return "available";
  return l.reason === "no_packaging_nutrition" ? "none" : "partial";
}

export function createOffAdapter(lookup: (code: string) => Promise<BarcodeLookup>, breaker?: Breaker): SourceAdapter<SourceHit> {
  return {
    id: "open_food_facts",
    priority: 1,
    accepts: "gtin",
    async lookup(code) {
      // An open breaker answers immediately: a provider that keeps failing is not waited on for its full timeout.
      if (breaker && !breaker.allow()) return { kind: "unavailable" };
      const off = await lookup(code);
      const down = off.kind === "unavailable" || off.kind === "service_unavailable";
      if (breaker) (down ? breaker.failure : breaker.success)();
      switch (off.kind) {
        case "ok":
        case "incomplete":
        case "unrecognised_schema": {
          const c = offCandidate(off);
          // The provider has a record we cannot even identify: that is neither "no match" nor a usable candidate.
          if (!c) return { kind: "unavailable" };
          return {
            kind: "found",
            payload: { candidates: [c], nutrition: offNutrition(off), detail: { k: "off", off } },
            sourceRef: c.sourceUrl,
            retrievedAt: c.retrievedAt,
            cached: off.kind !== "unrecognised_schema" && off.cached,
          };
        }
        case "not_found":
        case "code_mismatch": // OFF's answer is about a different product: for THIS barcode it has no match
          return { kind: "not_found" };
        case "rate_limited":
          return { kind: "rate_limited" };
        case "not_configured":
          return { kind: "not_configured" };
        default:
          return { kind: "unavailable" };
      }
    },
  };
}
