// resolveProduct(): runs the layers in order and always ends in something the user can act on. It never throws and never
// answers "not found": the worst case is "photograph the label", with a retry when a source was down.
// Paid web search runs only when NO source has a single nutrition value, and only when the caller asked for it (owner
// decision 2026-12-27). A partial record opens at once; the missing rest is offered as an optional photo.
import type { Discovery } from "@/products/productDiscovery";
import type { SourceHit } from "@/products/sources/types";
import { exactLayers, otherPack, type PackCandidate, type Wanted } from "./layers/layer1-cache";
import { estimateStaple, lookupPublic, type Discover } from "./layers/layer2-public";
import type { WebQuery, WebResult } from "./layers/layer3-web";
import { mergeLayers, toPayload, type LayerResult, type Merged } from "./merger";
import { coverage, getMissingRequiredFields, type ProductNutritionPayload, type RequiredField } from "./schema";

export type NextStep =
  | "none"
  /** Shown already; a back-label photo would fill what is missing. */
  | "optional_label"
  | "capture_label"
  /** A record exists but it may not be this product: the existing "is this yours?" step decides. */
  | "confirm_product"
  | "check_barcode";
/** available: it may help and this user may run it (send web: true). tried: already searched lately, found nothing. */
export type WebState = "not_needed" | "off" | "sign_in" | "limit" | "tried" | "available" | "searched";

export interface ResolveDeps {
  discover: Discover;
  findPacks(want: Wanted): Promise<PackCandidate[]>;
  web: { state(barcode: string | null): Promise<"off" | "sign_in" | "limit" | "tried" | "available">; run(q: WebQuery): Promise<WebResult | { kind: "limit" }> };
  now?: () => Date;
}
export interface ResolveRequest {
  barcode: string | null;
  /** Read from a front-of-pack photo ("no table on this small pack?"). */
  front?: { brand: string | null; name: string | null; flavour: string | null };
  /** The caller agreed to the paid web step. */
  web?: boolean;
  signal?: AbortSignal;
}
export interface Resolved {
  next: NextStep;
  /** A source did not answer: trying again may give more. */
  retry: boolean;
  web: WebState;
  missing: RequiredField[];
  merged: Merged | null;
  payload: ProductNutritionPayload | null;
  discovery: Discovery<SourceHit> | null;
}

const quiet = async <T>(run: () => Promise<T>, otherwise: T): Promise<T> => {
  try {
    return await run();
  } catch {
    return otherwise; // one broken step never ends the scan; the next layer or the photo takes over
  }
};

export async function resolveProduct(req: ResolveRequest, deps: ResolveDeps): Promise<Resolved> {
  const d = req.barcode ? await lookupPublic(deps.discover, req.barcode, req.signal) : null;
  const retry = !!req.barcode && (!d || d.kind === "unavailable" || (d.kind === "found" && d.incomplete.length > 0));
  const done = (next: NextStep, layers: LayerResult[] = [], web: WebState = "not_needed"): Resolved => {
    const merged = layers.length ? mergeLayers(layers) : null;
    const payload = merged && toPayload(merged, req.barcode);
    return { next, retry, web, merged, payload, missing: payload ? getMissingRequiredFields(payload) : [], discovery: d };
  };
  if (d?.kind === "bad_barcode") return done("check_barcode");
  if (d?.kind === "found" && d.verdict !== "exact" && !req.front) return done("confirm_product");

  const layers = d ? exactLayers(d) : [];
  const status = () => {
    const p = layers.length ? toPayload(mergeLayers(layers), req.barcode) : null;
    return p ? coverage(p) : "none";
  };
  const known = layers.length ? mergeLayers(layers).product : {};
  const want: Wanted = { barcode: req.barcode, brand: req.front?.brand ?? known.brand ?? null, name: req.front?.name ?? known.name ?? null, variant: req.front?.flavour ?? null };

  if (status() !== "complete" && want.brand && want.name) {
    const pack = otherPack(want, await quiet(() => deps.findPacks(want), []));
    if (pack) layers.push(pack);
  }
  if (status() === "none") {
    const staple = estimateStaple(layers.find((l) => l.ingredients)?.ingredients ?? null, want.name);
    if (staple) layers.push(staple);
  }
  let web: WebState = "not_needed";
  if (status() === "none") {
    web = await quiet(() => deps.web.state(req.barcode), "off");
    if (web === "available" && req.web) {
      const r = await quiet(() => deps.web.run({ barcode: req.barcode, brand: want.brand, name: [want.name, want.variant].filter(Boolean).join(" ") || null }), { kind: "failed" as const });
      web = r.kind === "limit" ? "limit" : "searched";
      if (r.kind === "found") layers.push(r.layer);
    }
  }
  if (req.front && !known.name && layers.length) layers.push({ layer: 4, origin: "your_packet", product: { name: want.name, brand: want.brand, variant: want.variant }, nutrients: [], ingredients: null });
  const c = status();
  return done(c === "none" ? "capture_label" : c === "complete" ? "none" : "optional_label", layers, web);
}
