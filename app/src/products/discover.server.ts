// The ONE server-side barcode discovery pipeline: the barcode route and the WhatsApp assistant both call this, so every
// caller gets the same sources, identity checks, caches, budgets and circuit breaker.
import "server-only";
import { anonClient } from "@/lib/server";
import { lookupBarcode } from "@/lib/off";
import { createBreaker } from "./breaker";
import { discoverByBarcode, type DiscoveryOptions } from "./productDiscovery";
import { createCatalogueAdapter, type CatalogueDb } from "./sources/catalogue";
import { createCommunityAdapter, isAgreedCommunity, type CommunityDb } from "./sources/community";
import { createOffAdapter } from "./sources/off";
import type { SourceHit } from "./sources/types";

const offBreaker = createBreaker({ threshold: 3, windowMs: 60_000, openMs: 60_000 });
/** Stage 1: curated catalogue + community records (local). Stage 2: Open Food Facts, only when stage 1 did not settle it. */
const productFor = (hit: SourceHit, sourceId: string) => (hit.detail.k === "catalogue" ? hit.detail.products.find((p) => p.id === sourceId) : undefined);
const adapters = [
  { ...createCatalogueAdapter(() => anonClient() as unknown as CatalogueDb | null), settles: (hit: SourceHit, c: { sourceId: string }) => !!productFor(hit, c.sourceId)?.nutrients.some((n) => n.declaredValue !== null) },
  { ...createCommunityAdapter(() => anonClient() as unknown as CommunityDb | null), settles: (hit: SourceHit, c: { sourceId: string }) => { const p = productFor(hit, c.sourceId); return !!p && isAgreedCommunity(p); } },
  { ...createOffAdapter(lookupBarcode, offBreaker), stage: 2 as const },
];

/** India is the market RAHASYA serves: a record sold only elsewhere is reported as "different market". */
export const discover = (code: string, opts: DiscoveryOptions = {}) => discoverByBarcode(code, adapters, { ...opts, evidence: { expectedMarket: "INDIA", ...opts.evidence } });
