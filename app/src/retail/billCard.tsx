// The bill summary card (1080×1350 PNG) shared by /api/bill-card and the secure share links. Fully deterministic:
// neutral bars from validated facts and the template headline; no AI free text, no prices, no customer data.
import { ImageResponse } from "next/og";
import Decimal from "decimal.js";
import { z } from "zod";
import { FACT_NUTRIENTS, type BillFact } from "@/retail/billFacts";
import { templateSummary } from "@/retail/billInsights";
import { t } from "@/lib/i18n";

export const ItemZ = z.object({
  id: z.string().regex(/^f\d{1,3}$/),
  kind: z.literal("item_amount"),
  item: z.string().min(1).max(60),
  nutrientId: z.enum(FACT_NUTRIENTS),
  value: z.string().regex(/^\d{1,7}(\.\d{1,3})?$/),
  unit: z.enum(["g", "mg"]),
  display: z.string().max(30),
  qty: z.number().int().min(1).max(99),
});
const OtherZ = z.object({ id: z.string().regex(/^f\d{1,3}$/), kind: z.enum(["basket_total", "missing", "suspicious"]) }).passthrough();
/** Optional per-product data for the customer's own on-device Family check and for same-category swaps. Product facts only. */
export const BasketItemZ = z.object({
  name: z.string().min(1).max(60),
  qty: z.number().int().min(1).max(99),
  /** From the record's own category; null when it has none. */
  kind: z.enum(["staple", "treat", "other"]).nullable().optional(),
  /** Catalogue id, when the record came from the catalogue (lets the server look up swaps). */
  ref: z.string().regex(/^[\w:-]{1,80}$/).nullable(),
  /** The product's barcode (to reopen it when it has no catalogue id). */
  code: z.string().regex(/^\d{8,14}$/).nullable(),
  /** The whole ingredient list or null, never part of one: a cut list could hide an allergen. */
  ing: z.string().max(4000).nullable(),
  /** The source's own allergen / trace tags, and whether its record contradicts itself. */
  allergens: z.array(z.string().max(60)).max(40).optional(),
  traces: z.array(z.string().max(60)).max(40).optional(),
  suspicious: z.boolean().optional(),
  /** Per whole pack, canonical units (g; kcal for energy). Absent = not declared. */
  amounts: z.partialRecord(z.enum(["energy", "protein", "total_sugars", "added_sugars", "saturated_fat", "trans_fat", "sodium", "fibre"]), z.string().regex(/^\d{1,7}(\.\d{1,3})?$/).nullable()),
});
export type BasketItem = z.infer<typeof BasketItemZ>;
export const CardBodyZ = z.object({ store: z.string().max(60), facts: z.array(z.union([ItemZ, OtherZ])).min(1).max(200), basket: z.array(BasketItemZ).max(200).optional(), /** The whole basket as a QR code would hold it (basketCode.ts). */ code: z.string().max(16_000).optional() });

const INK = "#1E2421";
const MUTED = "#5F6862";
const BAR = "#2B5C8A";
const TRACK = "#EEE8DC";

function bars(facts: z.infer<typeof ItemZ>[], nutrientId: "total_sugars" | "sodium", title: string) {
  const items = facts.filter((f) => f.nutrientId === nutrientId).sort((a, b) => new Decimal(b.value).cmp(a.value)).slice(0, 5);
  if (!items.length) return null;
  const max = Decimal.max(...items.map((f) => new Decimal(f.value)));
  return (
    <div style={{ display: "flex", flexDirection: "column", marginTop: 36 }}>
      <div style={{ fontSize: 34, fontWeight: 700, color: INK }}>{title}</div>
      {items.map((f) => (
        <div key={f.id} style={{ display: "flex", flexDirection: "column", marginTop: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 28, color: INK }}>
            <span>{`${f.item.slice(0, 34)}${f.qty > 1 ? ` × ${f.qty}` : ""}`}</span>
            <span style={{ fontWeight: 700 }}>{f.display}</span>
          </div>
          <div style={{ display: "flex", height: 18, borderRadius: 9, backgroundColor: TRACK, marginTop: 8 }}>
            <div style={{ display: "flex", width: `${max.gt(0) ? new Decimal(f.value).div(max).mul(100).toNumber() : 0}%`, height: 18, borderRadius: 9, backgroundColor: BAR }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export type CardBody = z.infer<typeof CardBodyZ>;

export function renderCard(card: CardBody): ImageResponse {
  const facts = card.facts as unknown as BillFact[];
  const items = card.facts.filter((f): f is z.infer<typeof ItemZ> => f.kind === "item_amount");
  const headline = templateSummary(facts, null).insights.find((i) => i.kind === "top_sugar_source")?.text_en ?? "";
  const missing = card.facts.filter((f) => f.kind === "missing" && (f as { nutrientId?: unknown }).nutrientId === null).length;
  return new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", backgroundColor: "#FBF8F1", padding: 64, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ display: "flex", width: 64, height: 64, borderRadius: 16, backgroundColor: "#1F7A4D", color: "white", fontSize: 38, fontWeight: 800, alignItems: "center", justifyContent: "center" }}>R</div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 36, fontWeight: 800, color: INK, letterSpacing: 2 }}>RAHASYA</div>
            <div style={{ fontSize: 24, color: MUTED }}>{t("card.subtitle", { store: card.store })}</div>
          </div>
        </div>
        <div style={{ display: "flex", marginTop: 40, fontSize: 40, fontWeight: 700, color: INK, lineHeight: 1.25 }}>{headline}</div>
        {bars(items, "total_sugars", t("card.sugar"))}
        {bars(items, "sodium", t("card.sodium"))}
        <div style={{ display: "flex", flexDirection: "column", marginTop: "auto", fontSize: 22, color: MUTED }}>
          {missing > 0 && <span>{t("card.partial", { n: missing })}</span>}
          <span>{t("card.declared")}</span>
        </div>
      </div>
    ),
    { width: 1080, height: 1350, headers: { "Cache-Control": "no-store" } },
  );
}
