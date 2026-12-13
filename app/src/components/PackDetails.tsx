"use client";
// T1 + T3 UI. What was read from the packet besides the table, and each printed claim checked against the label's own
// table (FSSAI Advertising and Claims Regulations 2018). Both stay collapsed; only what applies is shown.
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { PackText, ProductInfo } from "@/contracts";
import type { NutrientRecord } from "@/types/nutrition";
import { checkClaims, claimCitation, type ClaimResult } from "@/nutrition/claims";
import { t } from "@/lib/i18n";
import { Expander } from "./ui";
import { Badge, SK } from "./stitchKit";
import { RahasyaConnect } from "./RahasyaConnect";

const FIELDS = ["ingredients", "allergen_statement", "may_contain_statement", "veg_mark", "best_before", "mfg_date"] as const;
const value = (p: PackText, f: (typeof FIELDS)[number]): string | null =>
  f === "ingredients" ? p.ingredients
  : f === "allergen_statement" ? p.allergenStatement
  : f === "may_contain_statement" ? p.mayContainStatement
  : f === "veg_mark" ? (p.vegMark ? t(`pack.vegMark.${p.vegMark}`) : null)
  : f === "best_before" ? p.bestBefore
  : p.mfgDate;

/** "Also read from the packet": printed text as copied; a field that could not be read says "Check the packet". */
export function PackTextView({ pack }: { pack: PackText }) {
  const rows: { f: string; v: string | null; unread: boolean }[] = FIELDS.flatMap((f) => {
    const v = value(pack, f);
    const unread = pack.unreadable.includes(f);
    return v || unread ? [{ f, v, unread }] : [];
  });
  if (pack.unreadable.includes("claims")) rows.push({ f: "claims", v: null, unread: true });
  if (!rows.length) return null;
  return (
    <section className={`${SK.card} flex flex-col gap-gutter-xs`} data-testid="pack-text">
      {pack.unreadable.length > 0 && <p className="font-body text-body-sm text-on-surface-variant">{t("pack.unreadableNote")}</p>}
      <Expander label={t("pack.title", { n: rows.length })}>
        <dl className="flex flex-col gap-gutter-sm">
          {rows.map(({ f, v, unread }) => (
            <div key={f} className="flex flex-col gap-gutter-xs">
              <dt className="font-label text-label-sm text-on-surface-variant">{t(`pack.${f}`)}</dt>
              <dd className="font-body text-body-sm text-on-surface break-words">{unread ? <Badge tone="warning" icon="info">{t("pack.check")}</Badge> : v}</dd>
            </div>
          ))}
        </dl>
      </Expander>
    </section>
  );
}

const TONE = { consistent: "success", does_not_match_label: "warning", cannot_check: "neutral" } as const;
const OP: Record<string, string> = { lte: "claims.op.lte", lt: "claims.op.lt", gte: "claims.op.gte" };
const nutrientWord = (n: string) => (n === "saturated_fat_energy" ? t("claims.satEnergy") : t(`nutrient.${n}`));

/** One plain sentence for a result, using the label's printed value and the regulation's own limit. */
export function claimLine(r: ClaimResult): string {
  if (r.state === "cannot_check") return t(`claims.reason.${r.reason ?? "unknown_claim"}`);
  if (r.state === "consistent") return t("claims.matches");
  const d = r.detail ?? {};
  return d.words ? t("claims.mismatchWords", { words: d.words }) : t("claims.mismatchValue", { nutrient: nutrientWord(d.nutrient ?? ""), value: d.value ?? "", base: d.base ?? "", op: t(OP[d.op ?? "lte"]), limit: d.limit ?? "" });
}

/** The pre-filled Rahasya Connect text for a mismatch (the user can edit it before anything leaves the device). */
export function concernText(r: ClaimResult): string {
  const cite = claimCitation(r.cite) ?? "";
  const d = r.detail ?? {};
  return d.words
    ? t("claims.concernWords", { claim: r.claim, words: d.words, cite })
    : t("claims.concernValue", { claim: r.claim, nutrient: nutrientWord(d.nutrient ?? ""), value: d.value ?? "", base: d.base ?? "", op: t(OP[d.op ?? "lte"]), limit: d.limit ?? "", cite });
}

export function ClaimCheck({ scan }: { scan: { product: ProductInfo; nutrients: NutrientRecord[]; ingredients?: string | null; pack?: PackText } }) {
  const router = useRouter();
  const [report, setReport] = useState<ClaimResult | null>(null);
  const results = checkClaims(scan.pack?.claims, scan.nutrients, scan.ingredients ?? scan.pack?.ingredients);
  if (!results.length) return null;
  const off = results.filter((r) => r.state === "does_not_match_label").length;
  const ok = results.filter((r) => r.state === "consistent").length;
  return (
    <section aria-labelledby="claims-heading" className={`${SK.card} flex flex-col gap-gutter-xs`} data-testid="claim-check">
      <h2 id="claims-heading" className="font-headline text-title-md text-on-surface">
        {t("claims.title")}
      </h2>
      <p className="font-body text-body-sm text-on-surface-variant">{off ? t("claims.summaryOff", { n: off }) : ok ? t("claims.summaryOk") : t("claims.summaryNone")}</p>
      <Expander label={t("claims.see", { n: results.length })}>
        <ul className="flex flex-col divide-y divide-outline-variant">
          {results.map((r, i) => (
            <li key={i} className="flex flex-col gap-gutter-xs py-gutter-sm first:pt-0 last:pb-0" data-claim={r.state}>
              <div className="flex items-start justify-between gap-gutter-sm">
                <span className="font-label text-label-lg text-on-surface min-w-0 break-words">“{r.claim}”</span>
                <Badge tone={TONE[r.state]}>{t(`claims.state.${r.state}`)}</Badge>
              </div>
              <p className="font-body text-body-sm text-on-surface-variant text-pretty">{claimLine(r)}</p>
              {r.state !== "cannot_check" && claimCitation(r.cite) && <p className="font-body text-label-sm text-on-surface-variant">{t("claims.source", { cite: claimCitation(r.cite)! })}</p>}
              {r.state === "does_not_match_label" && (
                <button type="button" className={`${SK.pillOutline} self-start`} onClick={() => setReport(r)}>
                  {t("claims.report")}
                </button>
              )}
            </li>
          ))}
        </ul>
        <p className="pt-gutter-sm font-body text-label-sm text-on-surface-variant">{t("claims.note")}</p>
      </Expander>
      {report && <RahasyaConnect scan={scan} preset={{ category: "misleading_claim", description: concernText(report) }} onClose={() => setReport(null)} onPreference={() => router.push("/choose")} />}
    </section>
  );
}
