"use client";
// The app's side of the resolver: look a barcode up, estimate from a photo or a named food, read a label. Every answer is
// checked here, and every failure becomes a message key; nothing is ever reported as an empty success.
import { z } from "zod";
import { apiUrl } from "@/lib/apiUrl";
import { api, ApiError, bearer } from "@/lib/browser";
import { barcodeView, LOOKUP_ERROR, type BarcodeView, type Current } from "@/lib/productView";
import { sharingOn } from "@/lib/sharePref";
import { checkBarcode } from "@/products/barcode";
import type { EntryView, IdentityBlock } from "@/products/response";
import { QUALITY_V1 } from "@/lib/quality";
import { NutrientZ } from "@/trust/request";
import type { ExtractResult } from "@/types/catalogue";
import type { WebState } from "./orchestrator";
import { FIELD_OF, ORIGINS, REQUIRED_FIELDS } from "./schema";
import { resolvedToCurrent } from "./toCurrent";

const text = z.string().nullish();
const unit = z.enum(["g", "ml"]).nullish();
const tags = z.array(z.string());
const amount = z.string().regex(/^\d+(\.\d+)?$/);
const RowZ = NutrientZ.extend({ range: z.object({ low: amount, high: amount }).optional() });
const ViewZ = z.object({
  product: z.object({ name: text, brand: text, variant: text, netQty: text, netUnit: unit, servingQty: text, servingUnit: unit, category: text, fssaiLicence: text }),
  nutrients: z.array(RowZ),
  ingredients: z.string().nullable(),
  warn: z.object({ ingredients: z.string().nullable(), allergenTags: tags, tracesTags: tags }),
  clears: z.boolean(),
  estimated: z.boolean(),
  origin: z.enum(ORIGINS).nullable(),
  fromPack: z.string().nullable(),
  links: z.array(z.object({ title: z.string(), url: z.string().regex(/^https?:\/\//i) })),
});
const ResolvedZ = z.object({
  status: z.literal("ok"),
  next: z.enum(["none", "optional_label", "capture_label", "confirm_product", "check_barcode"]),
  retry: z.boolean(),
  web: z.enum(["not_needed", "off", "sign_in", "limit", "tried", "available", "searched"]),
  missing: z.array(z.enum(REQUIRED_FIELDS)),
  first: z.boolean(),
  view: ViewZ.nullable(),
  discovery: z.object({ status: z.number(), body: z.unknown() }).nullable(),
});
const FrontZ = z.object({ brand: z.string().nullable(), name: z.string().nullable(), flavour: z.string().nullable() });
export type Front = z.infer<typeof FrontZ>;
const FoodZ = z.object({ id: z.string(), name: z.string(), portions: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]) });
export type Food = z.infer<typeof FoodZ>;

export type Lookup =
  | { k: "product"; current: Current; settled: { identity: IdentityBlock; entry: EntryView } | null }
  | { k: "confirm"; identity: IdentityBlock; entries: EntryView[] }
  | {
      k: "capture";
      /** Nobody has this barcode, and every source was really asked. */
      first: boolean;
      /** The product is known, its nutrition is not. */
      known: { identity: IdentityBlock; entry: EntryView } | null;
      /** Why a source did not answer (message key); null when all did. */
      message: string | null;
      retry: boolean;
      web: WebState;
      storeInternal: boolean;
      providers?: IdentityBlock["providers"];
    }
  | { k: "check_barcode" }
  | { k: "error"; message: string; retry: boolean };

const settledIn = (f: BarcodeView | null) => (f?.k === "identified" && f.identity.verdict === "exact" ? { identity: f.identity, entry: f.entries[f.identity.groups[0].lead] } : null);

/** The answer of /api/products/resolve as one next step. Pure. */
export function readResolved(status: number, body: unknown, code: string): Lookup {
  if (status !== 200) {
    const known = LOOKUP_ERROR[(body as { error?: { code?: string } } | null)?.error?.code ?? ""];
    return { k: "error", ...(known ?? { message: "lookup.unavailable", retry: true }) };
  }
  const p = ResolvedZ.safeParse(body);
  if (!p.success) return { k: "error", ...LOOKUP_ERROR.unrecognised };
  const r = p.data;
  if (r.next === "check_barcode") return { k: "check_barcode" };
  const found = r.discovery ? barcodeView(r.discovery.status, r.discovery.body) : null;
  if (r.next === "confirm_product") return found?.k === "identified" ? { k: "confirm", identity: found.identity, entries: found.entries } : { k: "error", ...LOOKUP_ERROR.unrecognised };
  if (r.view && r.next !== "capture_label") return { k: "product", current: resolvedToCurrent(r.view, found, { code, missing: r.missing, retry: r.retry }), settled: settledIn(found) };
  const none = found?.k === "not_found" ? found : null;
  return {
    k: "capture", first: r.first, known: settledIn(found), retry: r.retry, web: r.web, storeInternal: !!none?.storeInternal, providers: none?.providers,
    message: found?.k === "error" ? found.message : r.discovery ? null : "lookup.unavailable",
  };
}

const offline = () => typeof navigator !== "undefined" && navigator.onLine === false;
const OFFLINE = { k: "error" as const, ...LOOKUP_ERROR.offline };

/** `web`: the user pressed "Search the web" (paid, signed in). It is never sent on our own initiative. */
export async function resolveBarcode(code: string, o: { signal?: AbortSignal; web?: boolean } = {}): Promise<Lookup> {
  if (offline()) return OFFLINE;
  try {
    const headers = { "Content-Type": "application/json", ...(o.web ? await bearer() : {}) };
    const res = await fetch(apiUrl("/api/products/resolve"), { method: "POST", headers, body: JSON.stringify({ barcode: code, ...(o.web ? { web: true } : {}) }), signal: o.signal, cache: "no-store" });
    return readResolved(res.status, await res.json().catch(() => null), code);
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    return OFFLINE;
  }
}

// ---------------------------------------------------------------- estimates
export type Estimate =
  | { k: "product"; current: Current }
  | { k: "foods"; foods: Food[] }
  | { k: "need_ingredients"; front: Front }
  | { k: "use_label_reader" }
  | { k: "retake" }
  | { k: "cannot_estimate" }
  | { k: "error"; message: string; signIn?: boolean };

/** The answer of /api/products/estimate. `front`: read from an earlier photo of the same pack. Pure. */
export function readEstimate(body: unknown, code: string | null, front: Front | null = null): Estimate {
  const b = (body ?? {}) as Record<string, unknown>;
  const read = FrontZ.safeParse(b.front).data ?? front;
  const bad: Estimate = { k: "error", message: "capture.err.unreadable" };
  switch (b.status) {
    case "ok": {
      const p = ResolvedZ.safeParse(b);
      if (!p.success || !p.data.view) return bad;
      const { view, discovery, missing, retry } = p.data;
      return { k: "product", current: resolvedToCurrent(view, discovery ? barcodeView(discovery.status, discovery.body) : null, { code, missing, retry, name: read, again: false }) };
    }
    case "estimate":
    case "ingredients_only": {
      const v = ViewZ.safeParse(b.view);
      if (!v.success) return bad;
      const food = FoodZ.safeParse(b.food).data;
      const has = new Set(v.data.nutrients.filter((n) => n.declaredValue !== null).map((n) => FIELD_OF[n.nutrientId]));
      const missing = REQUIRED_FIELDS.filter((f) => (f === "ingredients_raw" ? !v.data.ingredients : !has.has(f)));
      return { k: "product", current: resolvedToCurrent(v.data, null, { code, missing, name: food ? { name: food.name } : read, portions: food?.portions, again: false }) };
    }
    case "choose_food":
    case "foods": {
      const f = z.array(FoodZ).safeParse(b.foods);
      return f.success ? { k: "foods", foods: f.data } : bad;
    }
    case "need_ingredients":
      return read ? { k: "need_ingredients", front: read } : bad;
    case "use_label_reader":
    case "retake":
    case "cannot_estimate":
      return { k: b.status };
    default:
      return bad;
  }
}

const ERR: Record<string, string> = {
  rate_limited: "capture.err.busy", rate_limit_unavailable: "capture.err.provider", quota_exhausted: "capture.err.quota", quota_unavailable: "capture.err.provider", too_large: "capture.err.tooLarge",
  provider: "capture.err.provider", timeout: "capture.err.provider", not_configured: "scan.photoUnavailable", network: "app.offline", turnstile_failed: "capture.err.check", unauthenticated: "capture.err.signIn",
};
/** One plain sentence per failure of a photo or estimate request. */
export function photoError(e: unknown): { message: string; signIn?: boolean } {
  if (offline()) return { message: "app.offline" };
  const code = e instanceof ApiError ? e.code : "";
  return { message: ERR[code] ?? "capture.err.provider", ...(e instanceof ApiError && e.status === 401 ? { signIn: true } : {}) };
}

export async function estimatePhoto(blob: Blob, code: string | null, front: Front | null, signal?: AbortSignal): Promise<Estimate> {
  const form = new FormData();
  form.set("image", blob, "photo.jpg");
  if (code) form.set("barcode", code);
  try {
    return readEstimate(await api("/api/products/estimate", { method: "POST", body: form, signal }), code, front);
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    return { k: "error", ...photoError(e) };
  }
}
/** Free, no sign-in: list foods by name, or estimate the one the user picked. */
export async function estimateFood(q: { query: string } | { foodId: string }, code: string | null, signal?: AbortSignal): Promise<Estimate> {
  if (offline()) return { k: "error", message: "app.offline" };
  try {
    const res = await fetch(apiUrl("/api/products/estimate"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(q), signal, cache: "no-store" });
    const body = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
    return res.ok ? readEstimate(body, code) : { k: "error", message: ERR[body?.error?.code ?? ""] ?? "capture.err.provider" };
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    return { k: "error", message: "app.offline" };
  }
}

// ---------------------------------------------------------------- the label itself
/** Values may be shared only for a real barcode, and only while the Privacy switch is on. */
export const willShare = (code: string | null) => !!code && checkBarcode(code).kind === "gtin" && sharingOn();

export function labelForm(images: { nutrition: Blob; ingredients?: Blob | null; front?: Blob | null }, token: string, code: string | null): FormData {
  const form = new FormData();
  form.set("image", images.nutrition, "label.jpg");
  // The ingredients and front photos go in the SAME request: one model call, one quota unit (T1).
  if (images.ingredients) form.set("image_ingredients", images.ingredients, "ingredients.jpg");
  if (images.front) form.set("image_front", images.front, "front.jpg");
  form.set("turnstileToken", token);
  form.set("idempotencyKey", crypto.randomUUID());
  form.set("qualityVersion", QUALITY_V1.version);
  if (code) form.set("barcode", code);
  if (willShare(code)) form.set("share", "1");
  return form;
}
export const readLabel = (form: FormData, signal?: AbortSignal) => api<ExtractResult>("/api/extract", { method: "POST", body: form, signal });
