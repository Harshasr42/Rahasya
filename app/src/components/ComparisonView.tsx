"use client";
// Product Comparison (Stitch product_comparison/code.html), drawn from one snapshot: the same view for a Choose Better
// alternative, a saved one and the A/B picker. A missing value is "Unavailable", never 0; a trade-off or thin record is
// never called a recommendation.
import { useRef, useState } from "react";
import { Sym } from "./ui";
import { Badge, Banner, InfoNote, nutrientName, ProductTile, SK } from "./stitchKit";
import { SourceCompare } from "./SourceCompare";
import { SignInGate } from "./SignInGate";
import { useApp } from "./AppState";
import { api } from "@/lib/browser";
import { t } from "@/lib/i18n";
import Decimal from "decimal.js";
import { COMPARE_CONFIG } from "@/nutrition/compareConfig";
import { compareTwo } from "@/nutrition/compareTwo";
import { formatNutrient, type DisplayUnit } from "@/nutrition/format";
import { freshnessOf } from "@/nutrition/freshness";
import { GOAL_DIRECTION } from "@/nutrition/alternatives";
import { compareSide, scanFromSide, sideLabel } from "@/saved/build";
import { useSaved, type Outcome } from "@/saved/client";
import type { Feedback, Side, Snapshot } from "@/saved/snapshot";
import type { NutrientId } from "@/types/nutrition";

const s = (k: string) => t(`stitch.productComparison.${k}`);
const TABLE: NutrientId[] = ["energy", "protein", "carbohydrate", "total_sugars", "added_sugars", "fibre", "total_fat", "saturated_fat", "trans_fat", "sodium"];
const CARD = "bg-surface-container-lowest border border-outline-variant rounded-xl shadow-sm";

export function SourceBadge({ side, short = false }: { side: Side; short?: boolean }) {
  if (side.confirmed) return <Badge tone="success" icon="verified">{s("statusConfirmed")}</Badge>;
  if (side.source === "rahasya_catalogue") return <Badge tone="primary" icon="menu_book">{s(short ? "srcAltVal" : "sourceCatalogue")}</Badge>;
  if (side.source === "open_food_facts") return <Badge tone="warning" icon="public">{t("compare3.off")}</Badge>;
  return <Badge tone="neutral" icon="help_outline">{t(side.source === "manual" ? "compare3.typed" : side.source === "web" || side.source === "other_pack" || side.source === "estimate" ? `ab.src.${side.source}` : "compare3.unconfirmed")}</Badge>;
}

function ProductCard({ label, side, portion, alt }: { label: string; side: Side; portion: string; alt?: boolean }) {
  return (
    <article className={`h-full ${CARD} ${alt ? "border-primary" : ""} p-gutter-lg flex flex-col gap-gutter-sm`}>
      <span className={`font-label text-label-sm ${alt ? "text-primary" : "text-on-surface-variant"}`}>{label}</span>
      <div className="flex items-center gap-gutter-md">
        <ProductTile />
        <div className="flex-1 min-w-0 flex flex-col gap-gutter-xs">
          <h3 className="font-headline text-title-md text-on-surface text-pretty break-words">{sideLabel(side)}</h3>
          <div className="flex flex-wrap items-center gap-gutter-xs">
            <SourceBadge side={side} />
            <span className="px-gutter-sm py-gutter-xs rounded-full bg-surface-container-low border border-outline-variant font-label text-label-sm text-on-surface-variant tabular-nums">{t("compare3.portionChip", { portion })}</span>
          </div>
        </div>
      </div>
    </article>
  );
}

/** Either side may be any product here; only a catalogue or Open Food Facts alternative can be kept. */
export type Viewed = Omit<Snapshot, "alternative"> & { alternative: Side };
const keepable = (v: Viewed): v is Snapshot => v.alternative.source === "rahasya_catalogue" || v.alternative.source === "open_food_facts";

/** "4.0 g less total sugars per 30 g portion" for a comparison's own goal; null when the two are not comparable. */
export function difference(v: Viewed) {
  const r = compareTwo(compareSide(v.original), compareSide(v.alternative), false, v.portion);
  if (r.status !== "ok") return null;
  const g = r.amounts[v.goal];
  const diff = g?.a && g.b ? g.b.n - g.a.n : null;
  const nutrient = nutrientName(v.goal).toLowerCase();
  const portion = `${r.portion} ${r.unit}`;
  const amount = diff === null || !g?.a ? "" : formatNutrient(new Decimal(Math.abs(diff)), g.a.unit as DisplayUnit);
  const text =
    diff === null ? t("compare3.diffUnknown", { nutrient }) : diff === 0 ? t("compare3.diffSame", { nutrient, portion }) : t(diff < 0 ? "compare3.diffLess" : "compare3.diffMore", { amount, nutrient, portion });
  return { diff, text, nutrient };
}

export function ComparisonView({ snapshot, embedded = false, sample = false }: { snapshot: Viewed; embedded?: boolean; sample?: boolean }) {
  const { data } = useApp();
  const { original, alternative, goal } = snapshot;
  const r = compareTwo(compareSide(original), compareSide(alternative), false, snapshot.portion);

  if (r.status !== "ok") {
    const message =
      r.status === "same_product"
        ? t("ab.same")
        : r.status === "not_comparable"
          ? t(`ab.notComparable.${r.reason}`)
          : t("ab.basis", { a: r.aUnit ? `100 ${r.aUnit}` : t("ab.noBasis"), b: r.bUnit ? `100 ${r.bUnit}` : t("ab.noBasis") });
    return <Banner tone="warning" icon="balance" title={message} />;
  }

  const portion = `${r.portion} ${r.unit}`;
  const higher = GOAL_DIRECTION[goal] === "higher";
  const g = r.amounts[goal];
  const { diff, text: headline, nutrient } = difference(snapshot)!;
  const better = diff !== null && (higher ? diff > 0 : diff < 0);
  const max = Math.max(g?.a?.n ?? 0, g?.b?.n ?? 0) || 1;
  const rows = TABLE.filter((id) => id !== "trans_fat" || r.amounts[id]);
  const worse = rows.filter((id) => {
    const v = r.amounts[id];
    const dir = COMPARE_CONFIG.direction[id];
    if (id === goal || !v?.a || !v.b || !dir || v.a.text === v.b.text) return false;
    return dir === "higher" ? v.b.n < v.a.n : v.b.n > v.a.n;
  });
  const unavailable = rows.filter((id) => !r.amounts[id]?.a || !r.amounts[id]?.b);
  const stale = [original, alternative].filter((x) => freshnessOf(x.lastModified ?? x.retrievedAt).status === "stale");
  const bar = (label: string, value: { text: string; n: number } | null | undefined, alt: boolean) => (
    <div className="flex flex-col gap-gutter-xs">
      <div className="flex items-center justify-between gap-gutter-sm">
        <span className={`font-body text-body-md text-on-surface ${alt ? "font-semibold" : ""}`}>{label}</span>
        <span className={`font-headline text-title-md tabular-nums ${alt ? "text-primary" : "text-on-surface"}`}>{value?.text ?? s("valUnavailable")}</span>
      </div>
      <div className="w-full h-3 rounded-full bg-surface-container-low overflow-hidden" aria-hidden="true">
        <div className={`h-full rounded-full ${alt ? "bg-primary" : "bg-outline"}`} style={{ width: `${((value?.n ?? 0) / max) * 86}%` }} />
      </div>
    </div>
  );
  // One calm line of B against A (e.g. "-20% Sugar · +10% Sodium"); only nutrients both products declare. Never a winner.
  const pill = (["total_sugars", "sodium"] as const)
    .map((id) => {
      const v = r.amounts[id];
      if (!v?.a || !v.b || v.a.n <= 0) return null;
      const pct = Math.round(((v.b.n - v.a.n) / v.a.n) * 100);
      return `${pct > 0 ? "+" : pct < 0 ? "−" : "±"}${Math.abs(pct)}% ${nutrientName(id)}`;
    })
    .filter(Boolean)
    .join(" · ");
  const current = data.scan && (data.scan.product.barcode ?? data.scan.scanId) === original.ref ? data.scan : scanFromSide(original);

  return (
    <>
      <section aria-labelledby="products-heading">
        <h2 id="products-heading" className="sr-only">{t("compare3.products")}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md items-stretch">
          <ProductCard label={embedded ? t("ab.slot_a") : s("currentProdLabel")} side={original} portion={portion} />
          <ProductCard label={embedded ? t("ab.slot_b") : s("altProdLabel")} side={alternative} portion={portion} alt />
        </div>
      </section>

      <section aria-labelledby="summary-heading" className={SK.section}>
        <div className={SK.head}>
          <h2 id="summary-heading" className={SK.h2}>{s("summaryTitle")}</h2>
          <Badge tone="primary">{t(`choose.goal_${goal}`)}</Badge>
        </div>
        <article className={`${CARD} p-gutter-lg flex flex-col gap-gutter-md`}>
          <div className={`rounded-lg p-gutter-md flex items-center gap-gutter-sm ${better ? "bg-primary-container" : "bg-surface-container-low"}`}>
            <span className="w-9 h-9 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0">
              <Sym name={diff === null ? "question_mark" : diff < 0 ? "south" : diff > 0 ? "north" : "drag_handle"} className="text-[20px]" />
            </span>
            <p className={`font-headline text-title-md tabular-nums ${better ? "text-on-primary-container" : "text-on-surface"}`}>{headline}</p>
          </div>
          <div className="flex flex-col gap-gutter-md">
            {bar(s("sumCurrLabel"), g?.a, false)}
            {bar(s("sumAltLabel"), g?.b, true)}
          </div>
        </article>
      </section>

      <section aria-labelledby="table-heading" className={SK.section}>
        <div>
          <h2 id="table-heading" className={SK.h2}>{embedded ? t("ab.resultTitle") : s("tableTitle")}</h2>
          <p className="font-body text-body-sm text-on-surface-variant">{t("compare3.tableSub", { portion })}</p>
          {pill && (
            <span data-testid="tradeoff-pill" className="mt-gutter-xs inline-flex rounded-full border border-outline-variant/60 bg-black/[0.04] px-gutter-md py-gutter-xs font-label text-label-md text-on-surface tabular-nums">
              {pill}
            </span>
          )}
        </div>
        <article className={`${CARD} overflow-hidden`}>
          <table className="w-full table-fixed">
            <thead className="bg-surface-container-low border-b border-outline-variant">
              <tr className="font-label text-label-sm text-on-surface-variant">
                <th scope="col" className="w-[42%] px-gutter-md py-gutter-sm text-left font-[inherit]">{s("colNutrient")}</th>
                <th scope="col" className="w-[25%] py-gutter-sm text-right font-[inherit]">{s("colCurrent")}</th>
                <th scope="col" className="px-gutter-md py-gutter-sm text-right font-[inherit] text-on-surface">{s("colAlternative")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {rows.map((id) => {
                const v = r.amounts[id];
                const on = id === goal;
                const none = <span className="font-label text-label-sm italic text-on-surface-variant">{s("valUnavailable")}</span>;
                return (
                  <tr key={id} data-nutrient={id} className={on ? "bg-primary-container" : ""}>
                    <th scope="row" className={`px-gutter-md py-gutter-sm text-left ${on ? "font-label text-label-lg text-on-primary-container" : "font-body text-body-md font-normal text-on-surface"}`}>{nutrientName(id)}</th>
                    <td className={`py-gutter-sm text-right font-body text-body-md tabular-nums ${on ? "text-on-primary-container" : "text-on-surface-variant"}`}>{v?.a?.text ?? none}</td>
                    <td className={`px-gutter-md py-gutter-sm text-right tabular-nums ${on ? "font-headline text-title-md text-on-primary-container" : "font-body text-body-md font-semibold text-on-surface"}`}>{v?.b?.text ?? none}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </article>
      </section>

      <section aria-labelledby="why-heading" className={SK.section}>
        <h2 id="why-heading" className={SK.h2}>{s("whyTitle")}</h2>
        <article className={`${CARD} p-gutter-lg flex flex-col gap-gutter-sm`}>
          <p className="font-body text-body-md text-on-surface text-pretty">{better ? t(higher ? "compare3.whyMore" : "compare3.whyLess", { nutrient, portion }) : t("compare3.whyNone", { nutrient, portion })}</p>
          {(worse.length > 0 || !better) && <p className="font-body text-body-sm text-on-surface font-semibold">{t("compare3.notRecommendation")}</p>}
          {worse.length > 0 && <p className="font-body text-body-sm text-on-surface">{t("compare3.tradeOffs", { list: worse.map((id) => nutrientName(id).toLowerCase()).join(", ") })}</p>}
          {unavailable.length > 0 && <p className="font-body text-body-sm text-on-surface-variant">{t("compare3.unavailable", { list: unavailable.map((id) => nutrientName(id).toLowerCase()).join(", ") })}</p>}
          <p className="font-body text-body-sm text-on-surface-variant">
            {r.allergens.known
              ? t("compare3.allergens", { a: r.allergens.onlyA.join(", ") || "—", b: r.allergens.onlyB.join(", ") || "—" })
              : t("ab.allergensUnknown")}
          </p>
          {r.category === "similar" && <p className="font-body text-body-sm text-on-surface-variant">{t("ab.differentCategory")}</p>}
          {stale.length > 0 && <p className="font-body text-body-sm text-on-warning-container">{t("compare3.stale", { list: stale.map(sideLabel).join(", ") })}</p>}
          {r.suspicious.length > 0 && <p className="font-body text-body-sm text-error">{t("ab.suspicious", { name: r.suspicious.map((x) => sideLabel(x === "a" ? original : alternative)).join(", ") })}</p>}
          {embedded && <p className="font-label text-label-md text-on-surface">{t("ab.noWinner")}</p>}
        </article>
      </section>

      <section aria-labelledby="sources-heading" className={SK.section}>
        <h2 id="sources-heading" className={SK.h2}>{s("sourcesTitle")}</h2>
        <article className={`${CARD} p-gutter-lg flex flex-col gap-gutter-md`}>
          <div className="flex flex-col gap-gutter-sm">
            {([["srcCurrLabel", original], ["srcAltLabel", alternative]] as const).map(([k, side]) => (
              <div key={k} className="flex items-center justify-between gap-gutter-sm">
                <span className="font-body text-body-md text-on-surface-variant">{s(k)}</span>
                <SourceBadge side={side} short />
              </div>
            ))}
          </div>
          <InfoNote label={t("compare3.disclaimerLabel")}>{alternative.source === "rahasya_catalogue" ? s("srcDisclaimer") : t("compare3.offDisclaimer")}</InfoNote>
        </article>
      </section>
      <SourceCompare scan={current} />

      {keepable(snapshot) ? <Keep snapshot={snapshot} sample={sample} /> : <p className="font-body text-body-sm text-on-surface-variant">{t("savedAlt.cannotKeep")}</p>}
    </>
  );
}

/** Feedback and Save (server only), plus the existing shopping list for catalogue products. */
function Keep({ snapshot, sample }: { snapshot: Snapshot; sample: boolean }) {
  const saved = useSaved(!sample);
  const row = saved.find(snapshot);
  const [pending, setPending] = useState<null | { k: "save" } | { k: "feedback"; v: Feedback }>(null);
  const [problem, setProblem] = useState<Outcome | null>(null);
  const [listed, setListed] = useState<"yes" | "failed" | null>(null);
  const isSaved = !!row?.savedAt;
  // One request at a time: a double tap must not send the same save twice.
  const busy = useRef(false);
  const [working, setWorking] = useState(false);

  async function run(action: NonNullable<typeof pending>) {
    if (busy.current) return;
    busy.current = true;
    setWorking(true);
    setProblem(null);
    const out = action.k === "save" ? await saved.save(snapshot) : await saved.feedback(snapshot, action.v);
    busy.current = false;
    setWorking(false);
    if (out === "signed_out") return setPending(action);
    setPending(null);
    if (out !== "ok") setProblem(out);
  }
  const addToList = () =>
    api("/api/list", { method: "POST", body: JSON.stringify({ catalogueProductId: snapshot.alternative.ref }) }).then(
      () => setListed("yes"),
      () => setListed("failed"),
    );

  const answer = (v: Feedback, icon: string, label: string) => (
    <button
      type="button"
      disabled={sample || working}
      aria-pressed={row?.feedback === v}
      onClick={() => void run({ k: "feedback", v })}
      className={`inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded-full border font-label text-label-md transition-colors duration-state-change disabled:opacity-60 ${row?.feedback === v ? "bg-primary-container border-primary text-on-primary-container" : "bg-surface-container-low border-outline-variant text-on-surface"}`}
    >
      <Sym name={icon} className="text-[18px]" fill={row?.feedback === v} />
      <span>{label}</span>
    </button>
  );

  return (
    <>
      <section aria-labelledby="feedback-heading" className={SK.section}>
        <h2 id="feedback-heading" className={SK.h2}>{s("feedbackTitle")}</h2>
        <article className={`${CARD} p-gutter-lg flex flex-col gap-gutter-sm`}>
          <div className="flex flex-wrap items-center gap-gutter-sm">
            {answer("like", "favorite", s("likeBtn"))}
            {answer("not_relevant", "thumb_down", s("dislikeBtn"))}
          </div>
          <p role="status" className="font-body text-body-sm text-on-surface-variant">{row?.feedback ? t("compare3.feedbackKept") : t("compare3.feedbackHint")}</p>
        </article>
      </section>
      {pending && <SignInGate onSignedIn={() => void run(pending)} />}
      {problem && <Banner tone="error" icon="error" title={t(`savedAlt.problem.${problem}`)} />}
      <div className="flex flex-col gap-gutter-sm">
        <button type="button" disabled={sample || isSaved || working} aria-pressed={isSaved} onClick={() => void run({ k: "save" })} className={SK.primary}>
          <Sym name={isSaved ? "bookmark_added" : "bookmark_add"} className="text-[20px]" />
          <span>{isSaved ? s("savedAltBtn") : s("saveAltBtn")}</span>
        </button>
        {sample && <p className="font-body text-body-sm text-on-surface-variant text-center">{t("savedAlt.sample")}</p>}
        {!sample && snapshot.alternative.source === "rahasya_catalogue" && (
          <button type="button" onClick={() => void addToList()} className={SK.textLink}>
            {listed === "yes" ? t("choose.saved") : listed === "failed" ? t("app.errorGeneric") : t("choose.save")}
          </button>
        )}
      </div>
    </>
  );
}
