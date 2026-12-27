// Trust Engine: what do the app's real sources say about THIS product, and where do they differ? Pure; the sources
// are injected. Rules:
// - With a barcode, the shared discovery asks the catalogue and Open Food Facts in parallel. The catalogue is also
//   searched by name (it may hold the product without a barcode), and OFF text search is the last fallback.
// - A name match or a text-search hit is only a CANDIDATE ("Is this your product?"). Confirming one fetches the full
//   record by its code and validates it; a failed or thin record is "insufficient data".
// - Only an exact-barcode or user-confirmed record enters field comparison. Another variant, pack, market or barcode
//   is listed as not used, with the reason. Without a barcode nothing is "exact".
// - Each source is isolated and reports its own status; a failure is never "not found".
import type { ProductCandidate } from "@/contracts/candidate";
import { classifyCandidate, sameItem, type IdentityRequest } from "@/products/classify";
import { canonicalGtin, tokens } from "@/products/normalise";
import type { Discovery, DiscoveryOptions, Entry } from "@/products/productDiscovery";
import { entryRecord } from "@/products/response";
import { catalogueCandidate } from "@/products/sources/catalogue";
import type { SourceHit } from "@/products/sources/types";
import type { TextSearchResult } from "@/lib/off/textSearch";
import type { CatalogueProduct } from "@/types/catalogue";
import type { NutrientRecord } from "@/types/nutrition";
import { compareFields } from "./fields";
import type { CheckedSource, IdentityState, MatchBasis, Offer, SourceRecord, SourceStatus, SourceType, TrustReport, TrustRequest } from "./types";

export interface TrustDeps {
  discover(code: string, opts: DiscoveryOptions): Promise<Discovery<SourceHit>>;
  searchCatalogue(query: string): Promise<{ kind: "ok"; products: CatalogueProduct[] } | { kind: "unavailable" | "not_configured" }>;
  searchText(query: string): Promise<TextSearchResult>;
  now?: () => Date;
}

const MAX_OFFERS = 5;
const MAX_NOT_USED = 8;
/** A failure outranks "no match": a source that could not be asked never reads as "does not have it". */
const WEIGHT: Record<SourceStatus, number> = { matched: 5, rate_limited: 4, unavailable: 3, no_match: 2, not_configured: 1, not_searched: 0 };

const hasValues = (ns: NutrientRecord[]) => ns.some((n) => n.declaredValue !== null);
const keyOf = (c: ProductCandidate) => (c.barcode && canonicalGtin(c.barcode)) || `${c.source}:${c.sourceId}`;

/** Which kind of source a value comes from (shared with the trust line, trust/line.ts). null = not a record of this very
 *  product (a web listing, another pack size, an estimate), so it never enters the source comparison. */
const SOURCE_TYPE: Record<NutrientRecord["source"], SourceType | null> = {
  package_photo: "packet",
  user_correction: "correction",
  user_entry: "correction",
  open_food_facts: "off",
  catalogue_double_transcription: "catalogue",
  manufacturer: "catalogue",
  community: "catalogue",
  web: null,
  other_pack: null,
  estimate: null,
};
export const sourceTypeOf = (n: Pick<NutrientRecord, "source">): SourceType | null => SOURCE_TYPE[n.source];

/** The user's own values, one source per kind. A corrected value keeps what was read (see fields.ts). */
function ownRecords(req: TrustRequest): SourceRecord[] {
  const typeOf = sourceTypeOf;
  return (["packet", "correction", "catalogue", "off"] as const).flatMap((type): SourceRecord[] => {
    const nutrients = req.current.nutrients.filter((n) => typeOf(n) === type);
    if (!nutrients.length) return [];
    const mine = type === "packet" || type === "correction";
    return [
      {
        key: `yours:${type}`,
        type,
        match: mine ? "your_packet" : "user_confirmed",
        name: req.name,
        barcode: req.barcode,
        url: null,
        retrievedAt: req.current.retrievedAt,
        lastModified: mine ? null : req.current.lastModified,
        nutrients,
        ingredients: type === "packet" || !req.current.nutrients.some((n) => typeOf(n) === "packet") ? req.current.ingredients : null,
        allergenTags: type === "packet" || !req.current.nutrients.some((n) => typeOf(n) === "packet") ? req.current.allergenTags : [],
      },
    ];
  });
}

function entrySource(e: Entry<SourceHit>, match: MatchBasis): SourceRecord | null {
  const r = entryRecord(e.hit, e.candidate);
  if (!r) return null;
  const c = e.candidate;
  const base = { key: `${c.source}:${c.sourceId}`, match, name: [c.brand, c.name].filter(Boolean).join(" ") || null, barcode: c.barcode, url: c.sourceUrl };
  if (r.k === "catalogue") return catalogueSource(r.product, match);
  return {
    ...base,
    type: "off",
    retrievedAt: r.product.retrievedAt ?? e.retrievedAt,
    lastModified: r.product.sourceLastModified ?? null,
    nutrients: r.nutrients,
    ingredients: r.ingredients,
    allergenTags: r.allergenTags,
  };
}

function catalogueSource(p: CatalogueProduct, match: MatchBasis): SourceRecord {
  return {
    key: `rahasya_catalogue:${p.id}`,
    type: "catalogue",
    match,
    name: [p.brand, p.name].filter(Boolean).join(" ") || null,
    barcode: p.barcode,
    url: null,
    retrievedAt: null,
    lastModified: p.lastVerifiedAt || null,
    nutrients: p.nutrients,
    ingredients: p.ingredients,
    allergenTags: [], // the catalogue stores the declaration verbatim, not as tags
  };
}

/** Name search evidence: no barcode, so the best possible answer is "likely". */
function judgeByName(req: TrustRequest, c: ProductCandidate): { offer: boolean; reasons: string[] } {
  if (req.barcode && c.barcode && !sameItem(req.barcode, c.barcode)) return { offer: false, reasons: ["different_barcode"] };
  const evidence: IdentityRequest = { name: req.name, brand: req.brand, variant: req.variant, packText: req.packText, expectedMarket: "INDIA" };
  const v = classifyCandidate(evidence, c);
  if (v.verdict === "likely") return { offer: true, reasons: v.reasons };
  if (v.verdict === "different_variant" || v.verdict === "different_pack" || v.verdict === "different_market") return { offer: false, reasons: [v.verdict] };
  if (v.verdict === "insufficient" && req.brand) return { offer: false, reasons: v.reasons };
  // Names are written differently by different sources: offer it only when every word of the user's name is there.
  const have = new Set(tokens(`${c.brand ?? ""} ${c.name ?? ""}`));
  const want = tokens(req.name);
  if (!want.length || !want.every((w) => have.has(w))) return { offer: false, reasons: ["name_differs"] };
  if (req.variant && c.variant && tokens(req.variant).join(" ") !== tokens(c.variant).join(" ")) return { offer: false, reasons: ["different_variant"] };
  return { offer: true, reasons: ["name_only"] };
}

export async function verifyProduct(req: TrustRequest, deps: TrustDeps, signal?: AbortSignal): Promise<TrustReport> {
  const now = deps.now?.() ?? new Date();
  const status: Record<CheckedSource, SourceStatus> = { rahasya_catalogue: "not_searched", rahasya_community: "not_searched", open_food_facts: "not_searched", off_search: "not_searched", store_master: "not_configured" };
  const report = (id: CheckedSource, s: SourceStatus) => {
    if (WEIGHT[s] > WEIGHT[status[id]]) status[id] = s;
  };
  const used: SourceRecord[] = [];
  const offers = new Map<string, Offer>();
  const notUsed = new Map<string, Offer>();
  const reasons: string[] = [];
  let state: IdentityState = req.current.labelConfirmed && req.name ? "user_confirmed" : "unidentified";
  let insufficientData = false;
  const add = (s: SourceRecord | null) => {
    if (s && !used.some((u) => u.key === s.key)) used.push(s);
  };

  // a. Barcode discovery: the user's own barcode, else the code of the candidate they confirmed.
  const code = req.barcode ?? req.confirmed?.barcode ?? null;
  const confirmedHere = !!req.confirmed && (!req.confirmed.barcode || !req.barcode || sameItem(req.barcode, req.confirmed.barcode));
  if (code) {
    // A confirmation answers the question of wording, so the name is no longer evidence against the record; a different
    // brand, variant, pack or market still is.
    const d = await deps
      .discover(code, { signal, evidence: { name: confirmedHere ? null : req.name, brand: req.brand, variant: req.variant, packText: req.packText, expectedMarket: "INDIA" } })
      .catch((): null => null);
    if (!d) {
      report("rahasya_catalogue", "unavailable");
      report("open_food_facts", "unavailable");
    } else if (d.kind === "bad_barcode") reasons.push("barcode_invalid");
    else if (d.kind !== "cancelled") {
      for (const p of d.providers)
        report(p.source, p.status === "match" || p.status === "multiple" ? "matched" : p.status === "timeout" ? "unavailable" : p.status === "skipped" ? "not_searched" : p.status);
    }
    if (d?.kind === "found") {
      const best = d.groups[0];
      // Confirming settles WHICH group is meant; it never turns a different variant or pack into this product.
      const wanted = req.confirmed?.source === "off_search" ? "open_food_facts" : req.confirmed?.source;
      const groupWith = (test: (c: ProductCandidate) => boolean) => d.groups.find((g) => g.members.some((i) => test(d.entries[i].candidate)));
      const chosen = confirmedHere ? (groupWith((c) => c.source === wanted && c.sourceId === req.confirmed!.sourceId) ?? groupWith((c) => c.source === wanted)) : undefined;
      const usable = chosen && (chosen.verdict === "exact" || chosen.verdict === "likely") ? chosen : d.verdict === "exact" ? best : undefined;
      // "exact" only for the barcode on the user's own pack; a code taken from a confirmed candidate is their choice.
      const match: MatchBasis = req.barcode && usable?.verdict === "exact" && d.verdict === "exact" ? "exact_barcode" : "user_confirmed";
      d.entries.forEach((e, i) => {
        const group = d.groups.find((g) => g.members.includes(i));
        const k = `${e.source}:${e.candidate.sourceId}`;
        if (usable && group === usable) {
          const s = entrySource(e, match);
          if (s && hasValues(s.nutrients)) add(s);
          else notUsed.set(k, { candidate: e.candidate, reasons: ["no_readable_nutrition"] });
        } else if (!usable && group && (group.verdict === "exact" || group.verdict === "likely" || group.verdict === "ambiguous"))
          offers.set(keyOf(e.candidate) + e.source, { candidate: e.candidate, reasons: d.verdict === "ambiguous" ? d.reasons : group.reasons });
        else notUsed.set(k, { candidate: e.candidate, reasons: group ? [group.verdict, ...group.reasons] : ["returned_code_differs"] });
      });
      if (usable) state = match;
      else if (offers.size) {
        state = "needs_confirmation";
        reasons.push(...d.reasons);
      }
    }
    if (req.confirmed?.barcode && confirmedHere && !used.length) insufficientData = true;
  }

  // b. The catalogue by name, always: it may hold the product without a barcode.
  const query = [req.brand, req.name].filter(Boolean).join(" ").trim();
  if (req.name && query) {
    const r = await deps.searchCatalogue(query).catch(() => ({ kind: "unavailable" as const }));
    if (r.kind !== "ok") report("rahasya_catalogue", r.kind);
    else {
      let hit = false;
      for (const p of r.products) {
        const c = catalogueCandidate(p);
        if (!c || used.some((u) => u.key === `rahasya_catalogue:${p.id}`)) continue;
        hit = true;
        const j = judgeByName(req, c);
        if (!j.offer) notUsed.set(`rahasya_catalogue:${p.id}`, { candidate: c, reasons: j.reasons });
        else if (req.confirmed?.source === "rahasya_catalogue" && req.confirmed.sourceId === p.id) {
          if (hasValues(p.nutrients)) {
            add(catalogueSource(p, "user_confirmed"));
            insufficientData = false;
            state = state === "exact_barcode" ? state : "user_confirmed";
          } else insufficientData = true;
        } else offers.set(keyOf(c) + c.source, { candidate: c, reasons: j.reasons });
      }
      report("rahasya_catalogue", hit ? "matched" : "no_match");
    }
    if (req.confirmed?.source === "rahasya_catalogue" && !req.confirmed.barcode && !used.some((u) => u.key === `rahasya_catalogue:${req.confirmed!.sourceId}`)) insufficientData = true;
  }

  // c. No usable Open Food Facts record yet: its text search, which only ever yields candidates.
  if (req.name && query && !req.confirmed && !used.some((u) => u.type === "off") && ![...offers.values()].some((o) => o.candidate.source === "open_food_facts")) {
    const r = await deps.searchText(query).catch((): TextSearchResult => ({ kind: "unavailable" }) as TextSearchResult);
    if (r.kind !== "ok") report("off_search", r.kind === "rate_limited" || r.kind === "not_configured" ? r.kind : "unavailable");
    else {
      report("off_search", r.candidates.length ? "matched" : "no_match");
      for (const c of r.candidates) {
        const j = judgeByName(req, c);
        const key = keyOf(c);
        if ([...offers.values(), ...notUsed.values()].some((o) => keyOf(o.candidate) === key)) continue;
        (j.offer ? offers : notUsed).set(key, { candidate: c, reasons: j.reasons });
      }
    }
  }

  if (state === "unidentified" && offers.size) state = "needs_confirmation";
  // The user's own values stand beside the sources. Their copy of a database record is only used when the same
  // source did not answer now (so an outage still shows what they were looking at).
  const own = ownRecords(req).filter((s) => s.match === "your_packet" || !used.some((u) => u.type === s.type));
  const all = [...own, ...used];
  return {
    identity: { state, reasons },
    sources: (Object.keys(status) as CheckedSource[]).map((id) => ({ id, status: status[id] })),
    official: "none_supported",
    used: all.map(({ nutrients, ingredients, allergenTags, ...rest }) => (void nutrients, void ingredients, void allergenTags, rest)),
    fields: compareFields(all, now),
    offers: [...offers.values()].slice(0, MAX_OFFERS),
    notUsed: [...notUsed.values()].slice(0, MAX_NOT_USED),
    insufficientData,
    checkedAt: now.toISOString(),
  };
}
