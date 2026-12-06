// The ONE server-side barcode discovery pipeline: the barcode route and the WhatsApp assistant both call this, so every
// caller gets the same sources, identity checks, caches, budgets and circuit breaker.
import "server-only";
import { anonClient } from "@/lib/server";
import { lookupBarcode } from "@/lib/off";
import { createBreaker } from "./breaker";
import { discoverByBarcode, type DiscoveryOptions } from "./productDiscovery";
import { createCatalogueAdapter, type CatalogueDb } from "./sources/catalogue";
import { createOffAdapter } from "./sources/off";

const offBreaker = createBreaker({ threshold: 3, windowMs: 60_000, openMs: 60_000 });
const adapters = [createCatalogueAdapter(() => anonClient() as unknown as CatalogueDb | null), createOffAdapter(lookupBarcode, offBreaker)];

/** India is the market RAHASYA serves: a record sold only elsewhere is reported as "different market". */
export const discover = (code: string, opts: DiscoveryOptions = {}) => discoverByBarcode(code, adapters, { ...opts, evidence: { expectedMarket: "INDIA", ...opts.evidence } });
