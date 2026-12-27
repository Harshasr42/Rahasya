"use client";
// Calculate Portion (Stitch calculate_portion/code.html). Calculation is the existing engine (quickRows) on the
// label's own basis; units only where the pack supports them. Looking never logs: only "Add to Food Log" does.
import Link from "next/link";
import { useState, type ReactNode } from "react";
import Decimal from "decimal.js";
import { Expander, Sym } from "@/components/ui";
import { Banner, InfoNote, MemberPicker, nutrientName, ProductTile, SK } from "@/components/stitchKit";
import { ProductActions } from "@/components/ProductActions";
import { LensRowView } from "@/components/LensRowView";
import { useApp, type CurrentProduct } from "@/components/AppState";
import { addToToday, deleteEntry, liveMembers, useFamily } from "@/family/store";
import { amountsFor } from "@/family/amounts";
import { dayTotals } from "@/family/totals";
import { fitLine } from "@/family/fitText";
import { limitLines, productFit, type FitState, type MemberFit } from "@/family/productFit";
import { approxAmounts, fitInput } from "@/lib/productView";
import { teaspoons } from "@/nutrition/labelIntel";
import type { SanityResult } from "@/nutrition/sanity";
import type { TrustLine } from "@/trust/line";
import { localDay, type Member, type TrackedNutrient } from "@/family/model";
import { portionToQuantity, presetBase, stepPortion, type PortionChip } from "@/nutrition/portion";
import { portionLabel, sourceLabel } from "@/lib/labels";
import { FIELD_OF } from "@/lib/nutrition-resolver/schema";
import { t } from "@/lib/i18n";
import type { LensRow } from "@/nutrition/familyLens";
import type { NutrientId, Portion } from "@/types/nutrition";

const s = (k: string) => t(`stitch.calculatePortion.${k}`);
const ORDER: NutrientId[] = ["energy", "protein", "carbohydrate", "total_sugars", "added_sugars", "fibre", "total_fat", "saturated_fat", "trans_fat", "sodium", "salt", "cholesterol"];
const PRESETS = ["0.5", "1", "1.5", "2"];
const SIZES = ["small", "medium", "large"];

/** Canonical amount (kcal, or grams) → display; sodium in mg. */
function show(id: TrackedNutrient, v: string): string {
  const mg = id === "sodium";
  return `${new Decimal(v).mul(mg ? 1000 : 1).toDecimalPlaces(mg ? 0 : 1).toNumber().toLocaleString("en-IN")} ${id === "energy" ? "kcal" : mg ? "mg" : "g"}`;
}

/** no_copy: remembered, but web values are never kept on the device. */
export type Saved = "saved" | "no_copy" | "failed";
type Notice = { tone: "success" | "error"; title: string; body: string; entryId?: string; member?: Member } | null;

export function CalculatePortion({
  scan,
  title,
  brand,
  status,
  chips,
  portion,
  rows,
  setPortion,
  productLabel,
  sourceName,
  sample,
  onSave,
  backLink,
  cardExtra,
  notices,
  sanity = null,
  trust = null,
}: {
  scan: CurrentProduct;
  /** T6: identity · basis · checks, at the top of the product card. */
  trust?: TrustLine | null;
  /** The product's sanity result (one source for the banner and the "Who is this for?" card). */
  sanity?: SanityResult | null;
  title: string;
  brand: string | null;
  status: { confirmed: boolean; text: string };
  chips: PortionChip[];
  portion: Portion;
  rows: LensRow[];
  setPortion: (p: Portion) => void;
  productLabel: string;
  sourceName: string;
  sample: boolean;
  /** Keep this calculation on the device (existing saved-product snapshot, with the portion). */
  onSave: () => Promise<Saved>;
  backLink: { href: string; label: string } | null;
  cardExtra?: ReactNode;
  /** Source, safety and verification notices that apply to this product. */
  notices?: ReactNode;
}) {
  const { data, update } = useApp();
  const fam = useFamily();
  const members = liveMembers(fam);
  const member = members.find((m) => m.id === data.checkingFor) ?? null;
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  const ref = scan.nutrients.find((n) => n.declaredValue !== null) ?? scan.nutrients[0] ?? null;
  const amount = ref ? portionToQuantity(portion, ref) : null;
  const { servingQty, servingUnit } = scan.product;
  const serving = servingQty && servingUnit && Number(servingQty) > 0 ? { qty: servingQty, unit: servingUnit } : presetBase(scan.nutrients);
  const shownValue = amount ? amount.value : portion.kind === "pack" ? portion.fraction : portion.kind === "quantity" ? portion.value : portion.count;
  const shownUnit = amount ? amount.unit : t(portion.kind === "servings" ? "stitchx.portionServings" : portion.kind === "pieces" ? "stitchx.portionPieces" : "stitchx.portionPack");
  const ratio = amount && serving && amount.unit === serving.unit ? new Decimal(amount.value).div(serving.qty).toFixed(1) : null;
  const fit = fitInput(scan);
  // 100 g is only our base for the buttons: without a declared serving, no "printed serving" is claimed.
  const printed = servingQty || ref?.servingQty ? serving : null;
  const sizes = scan.finding?.portions?.map((g, i) => ({
    key: SIZES[i],
    portion: { kind: "quantity", value: String(g), unit: "g" } as Portion,
    label: `${t(`product.size.${SIZES[i]}`)} · ${g} g`,
    on: amount?.unit === "g" && new Decimal(amount.value).eq(g),
  }));
  const presets = sizes ?? PRESETS.map((m) => {
    const value = serving ? new Decimal(serving.qty).mul(m).toString() : m;
    const next: Portion = serving ? { kind: "quantity", value, unit: serving.unit } : { kind: "servings", count: m };
    const on = serving ? amount?.unit === serving.unit && new Decimal(amount.value).eq(value) : portion.kind === "servings" && portion.count === m;
    return { key: m, portion: next, label: serving ? `${value} ${serving.unit}` : `${m}×`, on: !!on };
  });
  const extras = chips.filter((c) => c.id === "pack" || c.id === "half_pack" || c.id === "piece");
  const asAmount = amount && portion.kind !== "pieces";
  const step = (dir: 1 | -1) => setPortion(stepPortion(asAmount ? { kind: "quantity", value: amount.value, unit: amount.unit } : portion, dir));
  function type(v: string) {
    if (!/^\d{0,5}(\.\d{0,2})?$/.test(v)) return;
    const n = v === "" || v === "." ? "0" : v;
    if (asAmount) setPortion({ kind: "quantity", value: n, unit: amount.unit });
    else setPortion(portion.kind === "pack" ? { ...portion, fraction: n } : portion.kind === "quantity" ? { ...portion, value: n } : { ...portion, count: n });
  }
  const portionText = amount ? `${amount.value} ${amount.unit}` : portionLabel(portion);
  const approx = approxAmounts(scan.nutrients, portion);
  // Each value names its source when they differ; when they are all the same, one line above the list says it.
  const mixed = new Set(scan.nutrients.filter((n) => n.declaredValue !== null).map((n) => n.source)).size > 1;
  const sourceOf = (r: LensRow) => (r.provenance.source === "other_pack" && scan.finding?.fromPack ? t("product.fromPack", { pack: scan.finding.fromPack }) : sourceLabel(r.provenance.source));
  const unknown = ORDER.filter((id) => scan.finding?.missing.some((f) => f === FIELD_OF[id]) && !rows.some((r) => r.nutrientId === id));
  const sorted = [...rows].sort((a, b) => ORDER.indexOf(a.nutrientId) - ORDER.indexOf(b.nutrientId));

  async function addToLog() {
    if (!member) return setNotice({ tone: "error", title: t("stitchx.addFailedTitle"), body: t("stitchx.pickMemberFirst") });
    setBusy(true);
    try {
      const e = await addToToday({ memberId: member.id, productLabel, productRef: scan.scanId, sourceLabel: sourceName, portion, records: scan.nutrients, sample });
      setNotice({ tone: "success", title: t("stitchx.addedTitle"), body: [t("stitchx.addedBody", { portion: portionText, name: member.name }), fit.estimated ? t("product.logNotCounted") : ""].join(" ").trim(), entryId: e.id, member });
    } catch {
      setNotice({ tone: "error", title: t("stitchx.addFailedTitle"), body: t("fam.form.saveFailed") });
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    const r = await onSave();
    setNotice(r === "no_copy" ? { tone: "success", title: t("stitchx.savedTitle"), body: t("product.savedNoCopy") } : r === "saved" ? { tone: "success", title: t("stitchx.savedTitle"), body: t("stitchx.savedBody") } : { tone: "error", title: t("stitchx.saveFailedTitle"), body: t("product.saveFailed") });
  }

  const stepBtn = "w-11 h-11 rounded-full bg-surface-container-low border border-outline-variant text-on-surface hover:bg-primary-container hover:border-sage-green flex items-center justify-center shrink-0 transition-colors duration-state-change";
  const chip = (on: boolean) =>
    `py-gutter-xs px-gutter-sm rounded-full font-label text-label-md tabular-nums transition-colors duration-state-change ${on ? "bg-primary text-on-primary" : "bg-surface-container-low border border-outline-variant text-on-surface hover:border-sage-green"}`;

  const seg = (on: boolean) =>
    `min-h-11 px-gutter-sm rounded-full font-label text-label-md tabular-nums transition-colors duration-state-change ${on ? "bg-white shadow-sm text-on-surface" : "text-on-surface-variant"}`;

  return (
    <>
      {notice && (
        <Banner
          tone={notice.tone}
          icon={notice.tone === "success" ? "check_circle" : "error"}
          title={notice.title}
          actions={
            notice.entryId ? (
              <>
                <Link href={`/family/member?id=${encodeURIComponent(notice.member!.id)}`} className={SK.pillPrimary}>
                  {t("who.seeDay", { name: notice.member!.name })}
                </Link>
                <button type="button" className={SK.pillOutline} onClick={() => void deleteEntry(notice.entryId!).then(() => setNotice(null))}>
                  {t("stitchx.undo")}
                </button>
              </>
            ) : undefined
          }
        >
          <p>{notice.body}</p>
        </Banner>
      )}

      <section aria-label={title}>
        <article className={`${SK.card} flex items-center gap-gutter-md`}>
          <ProductTile />
          <div className="flex-1 min-w-0 flex flex-col gap-gutter-xs">
            {brand && <p className="font-label text-label-sm text-on-surface-variant">{brand}</p>}
            <h2 data-product-name className="font-headline text-title-md text-on-surface text-pretty break-words">
              {title}
            </h2>
            <div className="flex flex-wrap items-center gap-gutter-xs pt-gutter-xs">
              <span className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ${status.confirmed ? "bg-success-container text-on-success-container" : "bg-surface-container-low text-on-surface-variant"}`}>
                <Sym name={status.confirmed ? "verified" : "info"} className="text-[13px]" />
                <span>{status.text}</span>
              </span>
              {printed && (
                <span className="px-gutter-sm py-gutter-xs rounded-full bg-surface-container-low border border-outline-variant font-label text-label-sm text-on-surface-variant tabular-nums">
                  {t("stitchx.servingChip", { qty: printed.qty, unit: printed.unit })}
                </span>
              )}
            </div>
            {trust && <TrustLineView line={trust} />}
            {cardExtra}
          </div>
        </article>
      </section>

      {members.length > 0 && (
        <FitCard
          fits={productFit(
            { ...fit, sanity, amounts: amountsFor(scan.nutrients, portion) },
            members,
            (id) => dayTotals(fam.entries, id, localDay()),
          )}
        />
      )}

      {notices}

      {chips.length === 0 ? (
        <InfoNote label={t("product.noValuesTitle")}>
          <p>{t(scan.finding ? "product.noEstimate" : "product.noValuesTitle")}</p>
        </InfoNote>
      ) : (
        <>
          <section aria-labelledby="portion-heading" className={SK.section}>
            <h2 id="portion-heading" className={SK.h2}>
              {s("portionTitle")}
            </h2>
            <article className={`${SK.card} flex flex-col gap-gutter-md`}>
              <div className="flex items-center justify-between gap-gutter-sm">
                <button type="button" aria-label={t("stitchx.decrease")} onClick={() => step(-1)} className={stepBtn}>
                  <Sym name="remove" className="text-[20px]" />
                </button>
                <label className="flex-1 min-w-0 flex items-center justify-center gap-gutter-xs rounded-lg border border-primary bg-surface px-gutter-md py-gutter-sm">
                  <span className="sr-only">{t("stitchx.portionInput", { unit: shownUnit })}</span>
                  <input inputMode="decimal" value={shownValue} onChange={(e) => type(e.target.value)} className="w-24 text-center border-0 bg-transparent p-0 font-headline text-headline-lg text-on-surface tabular-nums focus:ring-0" />
                  <span className="font-headline text-title-md text-on-surface-variant">{shownUnit}</span>
                </label>
                <button type="button" aria-label={t("stitchx.increase")} onClick={() => step(1)} className={stepBtn}>
                  <Sym name="add" className="text-[20px]" />
                </button>
              </div>
              <div className={`grid ${sizes ? "grid-cols-3" : "grid-cols-4"} gap-1 rounded-full bg-black/[0.04] p-1`} role="group" aria-label={s("portionTitle")}>
                {presets.map((p) => (
                  <button key={p.key} type="button" aria-pressed={p.on} onClick={() => setPortion(p.portion)} className={seg(p.on)}>
                    {p.label}
                  </button>
                ))}
              </div>
              {extras.length > 0 && (
                <div className="flex flex-wrap justify-center gap-gutter-sm" role="group" aria-label={t("stitchx.otherPortions")}>
                  {extras.map((c) => {
                    const on = JSON.stringify(c.portion) === JSON.stringify(portion);
                    return (
                      <button key={c.id} type="button" aria-pressed={on} onClick={() => setPortion(c.portion)} className={chip(on)}>
                        {t(`product.chip.${c.id}`)}
                        {c.amount && ` · ${c.amount.value} ${c.amount.unit}`}
                        {c.estimate && ` · ${t("product.estimate")}`}
                      </button>
                    );
                  })}
                </div>
              )}
              {printed && (
                <p className="font-body text-body-sm text-on-surface-variant text-center tabular-nums">
                  {ratio ? t("stitchx.servingRef", { qty: printed.qty, unit: printed.unit, ratio }) : t("stitchx.servingChip", { qty: printed.qty, unit: printed.unit })}
                </p>
              )}
            </article>
          </section>

          <section aria-labelledby="calc-heading" className={SK.section}>
            <div className={SK.head}>
              <h2 id="calc-heading" className={SK.h2}>
                {s("calcTitle")}
              </h2>
              <span className="px-gutter-sm py-gutter-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-sm tabular-nums">
                {amount ? t("stitchx.forPortion", { qty: amount.value, unit: amount.unit }) : portionText}
              </span>
            </div>
            {!mixed && sorted[0] && <p className="font-body text-body-sm text-on-surface-variant">{t("product.allFrom", { source: sourceOf(sorted.find((r) => r.kind === "calculated") ?? sorted[0]) })}</p>}
            <SpoonRow rows={rows} />
            <article className="bg-surface-container-lowest border border-outline-variant rounded-xl shadow-sm overflow-hidden" aria-live="polite">
              <ul className="divide-y divide-outline-variant">
                {sorted.map((r) => (
                  <LensRowView key={r.nutrientId} stitch row={r} portion={portion} servingQty={servingQty} servingUnit={servingUnit} approx={approx[r.nutrientId]} note={mixed && r.kind === "calculated" ? sourceOf(r) : undefined} />
                ))}
                {unknown.map((id) => (
                  <li key={id} data-nutrient={id} data-unknown className="flex items-center justify-between gap-gutter-sm px-gutter-lg py-gutter-md">
                    <span className="font-body text-body-md font-medium text-on-surface">{nutrientName(id)}</span>
                    <span className="rounded-full bg-surface-container-low px-gutter-sm py-gutter-xs font-label text-label-sm text-on-surface-variant">{t("product.notKnown")}</span>
                  </li>
                ))}
              </ul>
            </article>
          </section>
        </>
      )}

      {members.length > 0 && (
        <section aria-labelledby="who-heading" className={SK.section}>
          <div className={SK.head}>
            <h2 id="who-heading" className={SK.h2}>
              {s("whoTitle")}
            </h2>
            <button type="button" onClick={() => update({ checkingFor: null })} className="font-label text-label-sm text-primary hover:underline">
              {s("skipBtn")}
            </button>
          </div>
          <MemberPicker members={members} value={member?.id ?? null} onChange={(id) => update({ checkingFor: id })} label={s("whoTitle")} />
          {member && chips.length > 0 && fit.estimated && <p className="font-body text-body-sm text-on-surface-variant">{t("product.estimateNoLimits")}</p>}
          {member && chips.length > 0 && !fit.estimated && <Targets member={member} amounts={amountsFor(scan.nutrients, portion)} entries={fam.entries} />}
        </section>
      )}

      {status.confirmed ? (
        <Expander label={s("howCalc")}>
          <p className="font-body text-body-sm text-on-surface-variant">{s("calcNoteText")}</p>
        </Expander>
      ) : (
        <InfoNote label={s("calcNoteText")}>
          <p>{t("product.hypothetical")}</p>
        </InfoNote>
      )}

      <div className={SK.actions}>
        <button type="button" disabled={busy || chips.length === 0 || !(Number(shownValue) > 0)} onClick={() => void addToLog()} className={SK.primary}>
          <Sym name="add_circle" className="text-[20px]" />
          <span>{s("addLogBtn")}</span>
        </button>
        <button type="button" onClick={() => void save()} className={SK.secondary}>
          <Sym name="bookmark" className="text-[20px]" />
          <span>{s("saveCalcBtn")}</span>
        </button>
        {scan.nutrients.length > 0 && <ProductActions scan={scan} portion={portion} />}
        {backLink && (
          <Link href={backLink.href} className={SK.textLink}>
            {backLink.label}
          </Link>
        )}
      </div>
    </>
  );
}

const gramsOf = (r: LensRow | undefined) => (r && r.kind === "calculated" && r.unit === "g" ? r.unrounded : null);

/** Total sugar as teaspoons (same ≈ total sugar ÷ 4 g helper as the label intel), drawn as filled spoons. */
function SpoonRow({ rows }: { rows: LensRow[] }) {
  const n = teaspoons(gramsOf(rows.find((r) => r.nutrientId === "total_sugars")));
  if (n === null) return null;
  const less = n.startsWith("less");
  const count = less ? 0 : Number(n);
  const full = Math.floor(count);
  return (
    <div className={`${SK.card} flex flex-col gap-gutter-xs border-outline-variant/60 shadow-none`} data-testid="spoon-row">
      <p className="font-label text-label-md text-on-surface">
        <span className="tabular-nums">{less ? t("intel.tspLess") : t("intel.tsp", { n })}</span> {t("intel.tspTotal")}
      </p>
      <div className="flex flex-wrap gap-1" aria-hidden="true">
        {Array.from({ length: Math.min(full, 16) }, (_, i) => (
          <span key={i} className="h-3 w-5 rounded-full bg-primary" />
        ))}
        {count % 1 !== 0 && full < 16 && <span className="h-3 w-2.5 rounded-full bg-primary" />}
      </div>
      <p className="font-body text-label-sm text-on-surface-variant">{t("intel.tspHow")}</p>
    </div>
  );
}

const FIT_TONE: Record<FitState, string> = {
  avoid: "bg-error-container text-on-error-container",
  check: "bg-warning-container text-on-warning-container",
  fits: "bg-success-container text-on-success-container",
};
const FIT_ICON: Record<FitState, string> = { avoid: "error", check: "info", fits: "check_circle" };

/** "Who is this for?": one row per member — name, Avoid / Check / Fits, one reason; every reason behind one tap. */
/** One line: identity · basis · checks. What to check (and the licence format result) stays collapsed. */
function TrustLineView({ line }: { line: TrustLine }) {
  const checks = line.passed + line.toCheck.length ? t("trust.line.checks", { passed: line.passed, n: line.toCheck.length }) : t("trust.line.noChecks");
  const items = line.toCheck.map((c) =>
    c.kind === "field" ? t("trust.line.field", { nutrient: t(`nutrient.${c.nutrientId}`) }) : c.kind === "label" ? t("trust.line.label") : t("trust.line.licence"),
  );
  if (line.licence === "format_ok") items.push(t("trust.line.licenceOk"));
  return (
    <div data-trust-line className="flex flex-col pt-gutter-xs">
      <p className="flex items-start gap-gutter-xs font-body text-body-sm text-on-surface">
        <Sym name={line.toCheck.length ? "error" : "fact_check"} className={`text-[16px] shrink-0 mt-0.5 ${line.toCheck.length ? "text-error" : "text-primary"}`} />
        <span className="text-pretty">
          <span className="sr-only">{t("trust.line.label")}: </span>
          {[t(`trust.line.identity.${line.identity}`), t(`trust.line.basis.${line.basis}`), checks].join(" · ")}
        </span>
      </p>
      {items.length > 0 && (
        <Expander label={t("trust.line.details")}>
          <ul className="flex flex-col gap-gutter-xs font-body text-body-sm text-on-surface-variant list-disc pl-gutter-lg">
            {items.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
          {line.licence !== "not_read" && <p className="pt-gutter-xs font-body text-label-sm text-on-surface-variant">{t("trust.line.licenceSource")}</p>}
        </Expander>
      )}
    </div>
  );
}

function FitCard({ fits }: { fits: MemberFit[] }) {
  return (
    <section aria-labelledby="fit-heading" className={`${SK.card} flex flex-col gap-gutter-sm border-outline-variant/60 shadow-none`} data-testid="fit-card">
      <h2 id="fit-heading" className="font-headline text-title-md text-on-surface">
        {t("fit.title")}
      </h2>
      <ul className="flex flex-col divide-y divide-outline-variant">
        {fits.map((f) => (
          <li key={f.memberId} className="flex flex-col gap-gutter-xs py-gutter-sm first:pt-0 last:pb-0" data-fit={f.state}>
            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="font-label text-label-lg text-on-surface min-w-0 truncate">{f.name}</span>
              <span className={`shrink-0 inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ${FIT_TONE[f.state]}`}>
                <Sym name={FIT_ICON[f.state]} className="text-[13px]" />
                {t(`fit.state.${f.state}`)}
              </span>
            </div>
            <p className="font-body text-body-sm text-on-surface-variant text-pretty">{f.reasons[0] ? fitLine(f.reasons[0]) : t("fit.fits")}</p>
            {f.reasons.length > 1 && (
              <Expander label={t("fit.more", { n: f.reasons.length })}>
                <ul className="list-disc pl-gutter-lg font-body text-body-sm text-on-surface-variant">
                  {f.reasons.map((r, i) => (
                    <li key={i}>{fitLine(r)}</li>
                  ))}
                </ul>
              </Expander>
            )}
          </li>
        ))}
      </ul>
      <p className="font-body text-label-sm text-on-surface-variant">{t("fit.note")}</p>
    </section>
  );
}

/** F2: the chosen member's own references — today so far + THIS portion vs each, with its source. A value the label does
 *  not give shows "—", never 0; a nutrient without a reference is not shown. */
function Targets({ member, amounts, entries }: { member: Member; amounts: ReturnType<typeof amountsFor>; entries: Parameters<typeof dayTotals>[0] }) {
  const list = limitLines(member, amounts, dayTotals(entries, member.id, localDay()));
  return (
    <div className={`${SK.card} flex flex-col gap-gutter-sm`} data-testid="member-targets">
      <div className={SK.head}>
        <h3 className="font-headline text-title-md text-on-surface">{t("stitchx.memberTargets", { name: member.name })}</h3>
        {member.healthNotes[0] && <span className="px-gutter-sm py-gutter-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-sm">{t(`fam.note.${member.healthNotes[0]}`)}</span>}
      </div>
      {list.length === 0 && <p className="font-body text-body-sm text-on-surface-variant">{t("stitchx.noTargets")}</p>}
      {list.map((l) => {
        const id = l.nutrientId;
        const pct = l.total === null || Number(l.ref.value) <= 0 ? null : Math.round((Number(l.total) / Number(l.ref.value)) * 100);
        const c = l.ref.citation;
        return (
          <div key={id} className="flex flex-col gap-gutter-xs" data-limit={id} data-over={l.over || undefined}>
            <div className="flex items-center justify-between gap-gutter-sm font-body text-body-sm">
              <span className="text-on-surface font-medium">{t(`nutrient.${id}`)}</span>
              <span className={`tabular-nums ${l.over ? "text-error font-medium" : "text-on-surface-variant"}`}>
                {l.total === null ? "—" : show(id, l.total)} / {show(id, l.ref.value)}
                {pct !== null && ` (${pct}%)`}
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-black/[0.06] overflow-hidden">
              <div className={`h-full rounded-full ${l.over ? "bg-error" : "bg-primary"}`} style={{ width: `${Math.min(100, pct ?? 0)}%` }} />
            </div>
            <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
              {l.portion === null
                ? t("fit.f2.notDeclared")
                : l.today
                  ? t("fit.f2.todayPlus", { today: show(id, l.today), portion: show(id, l.portion), total: show(id, l.total!) })
                  : t("fit.f2.portionOnly", { portion: show(id, l.portion) })}
            </p>
            <p className="font-body text-label-sm text-on-surface-variant break-words">
              {t("fit.f2.source", { source: c ? `${c.source}, ${c.version}` : t(`fit.src.${l.ref.label}`) })}
              {l.ref.formula && ` · ${l.ref.formula}`}
            </p>
          </div>
        );
      })}
    </div>
  );
}
