// Layer 2: public databases. Open Food Facts is asked through the existing discovery (cache, shared budget, breaker), but
// a scan waits at most 2.5 s for it. USDA values ship with the app (data/refs/commonFoods.ts), so staples need no call.
// There is no barcode-to-title service: the one tried knew 2 of 26 Indian barcodes.
import type { Discovery, DiscoveryOptions } from "@/products/productDiscovery";
import type { SourceHit } from "@/products/sources/types";
export { estimateStaple } from "./layer5-estimate";

export const PUBLIC_TIMEOUT_MS = 2500;
export type Discover = (code: string, opts: DiscoveryOptions) => Promise<Discovery<SourceHit>>;

/** null = the lookup itself broke; the caller offers the label photo and a retry, never an error page. */
export const lookupPublic = (discover: Discover, code: string, signal?: AbortSignal) => discover(code, { timeoutMs: PUBLIC_TIMEOUT_MS, signal }).catch(() => null);
