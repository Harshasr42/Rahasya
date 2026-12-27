// What the resolver's routes send to the app: the merged records as printed (for the engine), the payload, and the next
// step. No raw provider answer and nothing about the caller.
import { shapeDiscovery } from "@/products/response";
import type { Merged } from "./merger";
import type { Resolved } from "./orchestrator";

export const productView = (m: Merged) => ({
  product: m.product,
  nutrients: m.nutrients,
  /** The list to show, and every source's words for the allergy check. */
  ingredients: m.ingredients?.text ?? null,
  warn: m.warn,
  clears: m.clears,
  estimated: m.base?.origin === "estimate",
  /** Where the shown values mainly come from; null when only ingredients are known. */
  origin: m.base?.origin ?? null,
  fromPack: m.fromPack,
  links: m.links,
});
export type ProductView = ReturnType<typeof productView>;

export const resolvedView = (r: Resolved) => ({
  status: "ok" as const,
  next: r.next,
  retry: r.retry,
  web: r.web,
  missing: r.missing,
  view: r.merged && r.payload ? productView(r.merged) : null,
  payload: r.payload,
  /** Nobody has this barcode: every source was asked, answered, and had no match. Never true when one was down or off. */
  first: r.discovery?.kind === "none" && !!r.discovery.canonicalCode && r.discovery.providers.length > 0 && r.discovery.providers.every((p) => p.status === "no_match"),
  // The identification itself, as /api/products/barcode/:code shapes it: names, candidates and what each source said.
  discovery: r.discovery ? shapeDiscovery(r.discovery) : null,
});
export type ResolvedView = ReturnType<typeof resolvedView>;
