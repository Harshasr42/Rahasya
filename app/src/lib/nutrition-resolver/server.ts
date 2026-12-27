// Server wiring for the resolver: real discovery, the name search of 0009, and the paid web step behind its key, a
// sign-in, the household's AI quota and a daily cap for everybody together. Missing pieces switch a step off, never fail.
import "server-only";
import { aiJson } from "@/lib/aiJson";
import { extractProvider } from "@/lib/extractor";
import { anonClient, hitIp, serviceClient, spendAiQuota, type Caller } from "@/lib/server";
import { queryCatalogue } from "@/products/catalogueSearch";
import { discover } from "@/products/discover.server";
import { canonicalGtin } from "@/products/normalise";
import { parseQuery } from "@/products/search";
import { packFromCache, packFromCatalogue, type PackCandidate, type Wanted } from "./layers/layer1-cache";
import { braveSearch, searchWeb } from "./layers/layer3-web";
import { resolveProduct, type ResolveDeps, type ResolveRequest } from "./orchestrator";
import { gs1Prefix } from "./schema";

/** A barcode the web search knew nothing about is not paid for again for this long. */
const RETRY_AFTER_MS = 30 * 86_400_000;
export const webDailyMax = () => {
  const n = Number(process.env.RESOLVER_WEB_DAILY_MAX ?? "200");
  return Number.isInteger(n) && n >= 0 ? n : 0; // a mistyped limit switches the paid step off
};

async function findPacks(w: Wanted): Promise<PackCandidate[]> {
  const text = [w.brand, w.name, w.variant].filter(Boolean).join(" ");
  const out: PackCandidate[] = [];
  const db = anonClient();
  const q = parseQuery(text.slice(0, 60));
  if (db && q.kind === "text") {
    const r = await queryCatalogue(db, q);
    if (r.kind === "ok") out.push(...r.ranked.slice(0, 10).flatMap((x) => packFromCatalogue(x.product) ?? []));
  }
  // An error here includes "0009 is not applied yet": then only the curated catalogue is searched.
  const r = await serviceClient()?.rpc("find_cached_products", { p_text: text, p_prefix: gs1Prefix(w.barcode), p_limit: 30 });
  if (r && !r.error) out.push(...(r.data as Parameters<typeof packFromCache>[0][]).flatMap((x) => packFromCache(x) ?? []));
  return out;
}

function webStep(caller: Caller | null): ResolveDeps["web"] {
  const key = process.env.BRAVE_SEARCH_API_KEY;
  return {
    async state(barcode) {
      if (!key || !extractProvider() || webDailyMax() === 0) return "off";
      if (!caller) return "sign_in";
      const gtin = barcode ? canonicalGtin(barcode) : null;
      const svc = serviceClient();
      if (gtin && svc) {
        const r = await svc.from("resolver_web_checks").select("checked_at").eq("barcode", gtin).eq("found", false).maybeSingle();
        if (r.data && Date.now() - new Date(r.data.checked_at as string).getTime() < RETRY_AFTER_MS) return "tried";
      }
      return "available";
    },
    async run(q) {
      if (!key || !caller) return { kind: "limit" };
      if (!(await hitIp("server", "resolver_web_day", 86_400, webDailyMax()).catch(() => false))) return { kind: "limit" }; // no limiter, no spending
      if ((await spendAiQuota(caller)) !== "ok") return { kind: "limit" };
      const started = Date.now();
      const r = await searchWeb(q, { search: braveSearch(key), ask: aiJson });
      console.info(JSON.stringify({ route: "resolver_web", result: r.kind, ms: Date.now() - started })); // never the product or the results
      const gtin = q.barcode ? canonicalGtin(q.barcode) : null;
      if (gtin && r.kind !== "failed") await serviceClient()?.from("resolver_web_checks").upsert({ barcode: gtin, found: r.kind === "found", checked_at: new Date().toISOString() });
      return r;
    },
  };
}

export const resolve = (req: ResolveRequest, caller: Caller | null) => resolveProduct(req, { discover, findPacks, web: webStep(caller) });
