// Server wiring for the Trust Engine: the same discovery, caches, budgets and breaker as the barcode route.
import "server-only";
import { searchText } from "@/lib/off";
import { anonClient } from "@/lib/server";
import { queryCatalogue } from "@/products/catalogueSearch";
import { discover } from "@/products/discover.server";
import { parseQuery } from "@/products/search";
import { verifyProduct, type TrustDeps } from "./engine";
import type { TrustRequest } from "./types";

const deps: TrustDeps = {
  discover,
  async searchCatalogue(query) {
    const db = anonClient();
    if (!db) return { kind: "not_configured" };
    const parsed = parseQuery(query.slice(0, 60));
    if (parsed.kind !== "text") return { kind: "ok", products: [] };
    const r = await queryCatalogue(db, parsed);
    return r.kind === "ok" ? { kind: "ok", products: r.ranked.slice(0, 8).map((x) => x.product) } : { kind: "unavailable" };
  },
  searchText: (q) => searchText(q.slice(0, 60)),
};

export const verify = (req: TrustRequest, signal?: AbortSignal) => verifyProduct(req, deps, signal);
