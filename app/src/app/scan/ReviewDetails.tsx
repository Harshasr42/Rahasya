"use client";
// Review Nutrition Details (Stitch review_nutrition_details/code.html), bound to the existing review logic:
// ScanScreen owns correction (PATCH), confirmation and column choice. Nothing is auto-confirmed; a value that is not
// on the label is "Unavailable", never 0. With a database record to check against, each row carries its result (G1).
import { decimalInput, implausible, nameInput } from "@/lib/inputRules";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Sym } from "@/components/ui";
import { SourceCompare } from "@/components/SourceCompare";
import { ProductActions } from "@/components/ProductActions";
import { PackTextView } from "@/components/PackDetails";
import { defaultPortion } from "@/nutrition/portion";
import { Badge, Banner, InfoNote, nutrientName, ProductTile, SK } from "@/components/stitchKit";
import type { Correction } from "@/components/NutrientRow";
import type { CurrentProduct } from "@/components/AppState";
import { basisValue, hundredUnit, type ViewBasis } from "@/nutrition/basisView";
import { verifyLabel, type VerifyStatus } from "@/nutrition/labelVerify";
import { UNIT_WHITELIST } from "@/nutrition/validate";
import { pendingRows } from "@/lib/productView";
import { validateNutritionPhysics } from "@/lib/nutrition-resolver/validator";
import { useSharing } from "@/lib/sharePref";
import { confirmRecord } from "@/nutrition/provenance";
import { basisLabel, sourceLabel } from "@/lib/labels";
import { t } from "@/lib/i18n";
import { api } from "@/lib/browser";
import { contributionFromScan } from "@/catalogue/fromScan";
import { BASES, type Basis, type DeclaredUnit, type NutrientId, type NutrientRecord } from "@/types/nutrition";

const s = (k: string) => t(`stitch.reviewNutritionDetails.${k}`);

const ORDER: NutrientId[] = ["energy", "protein", "carbohydrate", "total_sugars", "added_sugars", "fibre", "total_fat", "saturated_fat", "trans_fat", "sodium", "salt", "cholesterol"];

const VERIFY: Partial<Record<VerifyStatus, { tone: "success" | "warning" | "neutral"; icon: string; key: string }>> = {
  VERIFIED: { tone: "success", icon: "done_all", key: "verifyMatch" },
  NEEDS_REVIEW: { tone: "warning", icon: "compare_arrows", key: "verifyReview" },
  USER_VERIFICATION_REQUIRED: { tone: "warning", icon: "compare_arrows", key: "verifyReview" },
  NOT_AVAILABLE: { tone: "neutral", icon: "remove", key: "verifyMissing" },
};

function StatusBadge({ r }: { r: NutrientRecord }) {
  if (r.extractionState === "not_readable" || r.extractionState === "not_declared" || r.declaredValue === null)
    return <Badge tone="neutral" icon="help_outline">{s("stMissing")}</Badge>;
  if (r.extractionState === "needs_review") return <Badge tone="warning" icon="error">{s("stReview")}</Badge>;
  if (r.extractionState === "user_confirmed") return <Badge tone="success" icon="verified">{t("stitchx.confirmed")}</Badge>;
  if (r.extractionState === "corrected_by_user") return <Badge tone="success" icon="edit">{t("state.corrected_by_user")}</Badge>;
  if (r.extractionState === "external_record") return <Badge tone="neutral" icon="public">{sourceLabel(r.source)}</Badge>;
  return <Badge tone="success" icon="check_circle">{s("stClear")}</Badge>;
}

function Row({ r, view, label, verify, onSave }: { r: NutrientRecord; view: ViewBasis; label: string; verify?: VerifyStatus; onSave: (c: Correction) => Promise<void> | void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [unit, setUnit] = useState<DeclaredUnit>("g");
  const [basis, setBasis] = useState<Basis>("per_100g");
  const [invalid, setInvalid] = useState(false);
  const shown = basisValue(r, view);
  const check = verify ? VERIFY[verify] : undefined;

  function open() {
    setValue(r.declaredValue ?? "");
    setUnit(r.declaredUnit ?? UNIT_WHITELIST[r.nutrientId][0]);
    setBasis(r.basis ?? "per_100g");
    setInvalid(false);
    setEditing((e) => !e);
  }
  async function save() {
    const v = value.trim();
    if (v !== "" && (!/^\d+(\.\d+)?$/.test(v) || implausible(v, unit, basis))) return setInvalid(true);
    await onSave({ declaredValue: v === "" ? null : v, declaredUnit: v === "" ? null : unit, basis });
    setEditing(false);
  }

  return (
    <li data-nutrient={r.nutrientId} className={`p-gutter-md flex flex-col gap-gutter-xs ${r.extractionState === "needs_review" ? "bg-warning-container/30" : ""}`}>
      <div className="flex items-center justify-between gap-gutter-sm">
        <div className="min-w-0 flex flex-col gap-gutter-xs">
          <p className="font-headline text-title-md font-semibold text-on-surface">{label}</p>
          {/* A plain block, as in Stitch (its line box sets the row height). */}
          <div className="space-x-gutter-xs">
            <StatusBadge r={r} />
            {check && <Badge tone={check.tone} icon={check.icon}>{t(`stitchx.${check.key}`)}</Badge>}
          </div>
        </div>
        <div className="flex items-center gap-gutter-sm shrink-0">
          {r.declaredValue === null ? (
            <span className="font-body text-body-sm text-on-surface-variant">{t("stitchx.unavailable")}</span>
          ) : (
            <span className="font-headline text-title-md text-on-surface tabular-nums text-right">
              {shown ?? r.declaredValue} <span className="font-body text-body-sm text-on-surface-variant">{r.declaredUnit}</span>
              {/* It cannot be converted to the chosen basis: the printed figure stays, with its own basis. */}
              {shown === null && <span className="block font-body text-label-sm text-on-surface-variant">{basisLabel(r)}</span>}
            </span>
          )}
          <button
            type="button"
            aria-label={`${t("scan.edit")} ${label}`}
            aria-expanded={editing}
            onClick={open}
            className="w-10 h-10 rounded-full bg-surface-container-low border border-outline-variant text-on-surface-variant hover:text-primary hover:border-primary flex items-center justify-center transition-colors duration-state-change"
          >
            <Sym name="edit" className="text-[16px]" />
          </button>
        </div>
      </div>
      {editing && (
        <div className="mt-gutter-xs pt-gutter-sm border-t border-outline-variant grid grid-cols-2 gap-gutter-sm">
          <input autoFocus inputMode="decimal" aria-label={label} aria-invalid={invalid} value={value} placeholder={t("stitchx.valuePlaceholder")} onChange={(e) => (setValue(decimalInput(e.target.value, 5, 3)), setInvalid(false))} className={`${SK.input} col-span-2 tabular-nums`} />
          <select aria-label={t("stitchx.fieldUnit")} value={unit} onChange={(e) => setUnit(e.target.value as DeclaredUnit)} className={SK.input}>
            {UNIT_WHITELIST[r.nutrientId].map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
          <select aria-label={t("stitchx.fieldBasis")} value={basis} onChange={(e) => setBasis(e.target.value as Basis)} className={SK.input}>
            {BASES.map((b) => (
              <option key={b} value={b}>
                {t(`basis.${b === "per_serving" ? "per_serving_short" : b}`)}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => void save()} className={SK.pillPrimary}>
            {t("stitchx.save")}
          </button>
          <button type="button" onClick={() => setEditing(false)} className={SK.pillOutline}>
            {t("stitchx.cancel")}
          </button>
          {invalid && (
            <p role="alert" className="col-span-2 font-body text-body-sm text-error">
              {t("stitchx.invalidValue")}
            </p>
          )}
        </div>
      )}
    </li>
  );
}

export function ReviewDetails({
  scan,
  reference,
  columnConflict,
  isLocal,
  canContinue,
  onCorrect,
  onConfirm,
  onColumn,
  onProduct,
  onRetake,
  children,
}: {
  scan: CurrentProduct;
  /** The database record this label is being checked against, if any (Smart Label Verification). */
  reference: CurrentProduct | null;
  columnConflict: boolean;
  isLocal: boolean;
  canContinue: boolean;
  onCorrect: (r: NutrientRecord, c: Correction) => Promise<void> | void;
  onConfirm: (rows: NutrientRecord[]) => Promise<void> | void;
  onColumn: (keep: "per_serving" | "per_100g") => void;
  onProduct: (name: string | null, brand: string | null) => void;
  onRetake: () => void;
  /** The verification panel (existing decisions UI), when a database record is being checked. */
  children?: ReactNode;
}) {
  const { product, nutrients } = scan;
  const unit100 = hundredUnit(nutrients);
  const [view, setView] = useState<ViewBasis>(() => (nutrients.length && nutrients.every((n) => n.basis === "per_serving" || n.basis === null) ? "per_serving" : "per_100"));
  const [editingProduct, setEditingProduct] = useState(false);
  const [name, setName] = useState(product.name ?? "");
  const [brand, setBrand] = useState(product.brand ?? "");
  const pending = pendingRows(nutrients);
  // Sharing follows the Privacy switch. A label that passed every check was already shared when it was read, so it goes
  // again only when the user corrected something; a doubtful one goes once the user confirmed it AND the checks pass.
  const [shareNote, setShareNote] = useState<string | null>(null);
  const sharing = useSharing();
  const alreadyShared = nutrients.some((n) => n.evidenceStatus === "live_decoded") && !nutrients.some((n) => n.extractionState === "corrected_by_user");
  const settled = nutrients.map((n) => (pending.awaiting.includes(n) ? confirmRecord(n) : n));
  const shareable =
    sharing && !isLocal && !alreadyShared && !pending.needsReview.length && validateNutritionPhysics(settled, scan.pack?.ingredients, scan.pack ?? {}).ok && contributionFromScan(product, nutrients, pending.awaiting, scan.pack) !== null;
  async function confirmAndShare() {
    const rows = pending.awaiting;
    const body = shareable ? contributionFromScan(product, nutrients, rows, scan.pack) : null;
    await onConfirm(rows);
    if (!body) return;
    try {
      await api("/api/catalogue/contribute", { method: "POST", body: JSON.stringify(body) });
      setShareNote(t("share.done"));
    } catch {
      setShareNote(t("share.failed"));
    }
  }
  const rows = [...nutrients].sort((a, b) => ORDER.indexOf(a.nutrientId) - ORDER.indexOf(b.nutrientId));
  const doubled = new Set(nutrients.filter((n, i) => nutrients.findIndex((m) => m.nutrientId === n.nutrientId) !== i).map((n) => n.nutrientId));
  const results = reference ? verifyLabel({ product: reference.product, nutrients: reference.nutrients, ingredients: reference.ingredients, allergenTags: reference.allergenTags }, { product, nutrients }) : [];

  const qty = product.servingQty;
  const qtyUnit = product.servingUnit;
  const basisText = view === "per_100" ? t("stitchx.per100", { unit: unit100 }) : qty && qtyUnit ? t("stitchx.perServing", { qty, unit: qtyUnit }) : t("stitchx.perServingNone");
  const isPrinted = (n: NutrientRecord) => (view === "per_serving" ? n.basis === "per_serving" : n.basis === "per_100g" || n.basis === "per_100ml");
  const printedView = nutrients.some((n) => n.declaredValue !== null && isPrinted(n));
  // A label printed in both columns: the list follows the basis chosen above and shows that column only. A row that
  // needs fixing is never hidden.
  const shownRows = rows.filter(
    (r) => !doubled.has(r.nutrientId) || r.extractionState === "needs_review" || isPrinted(r) || !rows.some((o) => o !== r && o.nutrientId === r.nutrientId && isPrinted(o)),
  );
  const calculable = nutrients.some((n) => basisValue(n, view) !== null);
  const explain = printedView
    ? t("stitchx.explainLabel", { basis: view === "per_100" ? t("stitchx.basisPer100Lower", { unit: unit100 }) : t("stitchx.basisPerServingLower") })
    : calculable && qty && qtyUnit
      ? t("stitchx.explainCalc", { from: view === "per_serving" ? `100 ${unit100}` : `${qty} ${qtyUnit}`, to: view === "per_serving" ? `${qty} ${qtyUnit}` : `100 ${unit100}` })
      : t("stitchx.explainNone");
  const photo = nutrients.some((n) => n.source === "package_photo");
  const confirmed = pending.awaiting.length === 0 && canContinue;

  function saveProduct() {
    onProduct(name.trim() || null, brand.trim() || null);
    setEditingProduct(false);
  }

  const segment = (v: ViewBasis, label: string) => (
    <button
      type="button"
      aria-pressed={view === v}
      onClick={() => setView(v)}
      className={`py-gutter-xs px-gutter-md rounded-full font-label text-label-md transition-colors duration-state-change ${view === v ? "bg-primary text-on-primary" : "text-on-surface-variant hover:text-on-surface"}`}
    >
      {label}
    </button>
  );

  return (
    <>
      {confirmed && (
        <Banner
          tone="success"
          icon="check_circle"
          title={s("confirmTitle")}
          actions={
            <>
              <Link href="/product" className="inline-flex items-center gap-gutter-xs px-gutter-lg py-gutter-xs rounded-full bg-primary text-on-primary font-label text-label-md">
                <span>{s("nextPortionBtn")}</span>
                <Sym name="arrow_forward" className="text-[16px]" />
              </Link>
              <Link href="/choose" className="inline-flex items-center gap-gutter-xs px-gutter-lg py-gutter-xs rounded-full bg-surface-container-lowest border border-outline-variant text-on-surface font-label text-label-md">
                {t("stitchx.chooseBetter")}
              </Link>
            </>
          }
        >
          <p>{s("confirmBody")}</p>
        </Banner>
      )}
      {children}

      <section aria-labelledby="product-heading" className={SK.section}>
        <div className={SK.head}>
          <h2 id="product-heading" className={SK.h2}>
            {s("prodSectionTitle")}
          </h2>
          <button type="button" aria-expanded={editingProduct} onClick={() => setEditingProduct((e) => !e)} className="font-label text-label-sm text-primary hover:underline">
            {s("editBtn")}
          </button>
        </div>
        <article className={`${SK.card} flex flex-col gap-gutter-md`}>
          <div className="flex items-center gap-gutter-md">
            <ProductTile />
            <div className="flex-1 min-w-0 flex flex-col gap-gutter-xs">
              {product.brand && <p className="font-label text-label-md text-on-surface-variant">{product.brand}</p>}
              <h3 className="font-headline text-title-lg text-on-surface text-pretty">
                {[product.name, product.variant].filter(Boolean).join(" · ") || t("scan.productNotOnPhoto")}
              </h3>
            </div>
          </div>
          {editingProduct && (
            <div className="pt-gutter-md border-t border-outline-variant flex flex-col gap-gutter-sm">
              <label className="flex flex-col gap-gutter-xs font-label text-label-sm text-on-surface">
                {s("fieldProdName")}
                <input value={name} maxLength={120} onChange={(e) => setName(nameInput(e.target.value, 120))} className={SK.input} />
              </label>
              <label className="flex flex-col gap-gutter-xs font-label text-label-sm text-on-surface">
                {s("fieldBrandName")}
                <input value={brand} maxLength={80} onChange={(e) => setBrand(nameInput(e.target.value, 80))} className={SK.input} />
              </label>
              <p className="font-body text-body-sm text-on-surface-variant">{t("stitchx.productLocalNote")}</p>
              <div className="flex justify-end pt-gutter-xs">
                <button type="button" onClick={saveProduct} className={SK.pillPrimary}>
                  {s("saveProdBtn")}
                </button>
              </div>
            </div>
          )}
        </article>
      </section>

      <section aria-labelledby="serving-heading" className={SK.section}>
        <h2 id="serving-heading" className={SK.h2}>
          {s("servingTitle")}
        </h2>
        <article className={`${SK.card} flex flex-col gap-gutter-md`}>
          <div className={SK.head}>
            <div>
              <p className="font-body text-body-sm text-on-surface-variant">{s("printedServingLabel")}</p>
              <p className="font-headline text-title-md text-on-surface tabular-nums">{qty && qtyUnit ? `${qty} ${qtyUnit}` : t("stitchx.servingUnknown")}</p>
            </div>
            <span className={`px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ${printedView ? "bg-primary-container text-on-primary-container" : "bg-butter-yellow text-on-butter-yellow"}`}>
              {t(printedView ? "stitchx.basisFromLabel" : "stitchx.basisCalculated", { basis: basisText })}
            </span>
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-on-surface-variant">{s("refBasisLabel")}</span>
            <div className="grid grid-cols-2 gap-gutter-xs p-gutter-xs rounded-full bg-surface-container-low border border-outline-variant" role="group" aria-label={s("refBasisLabel")}>
              {segment("per_100", t("stitchx.per100", { unit: unit100 }))}
              {segment("per_serving", qty && qtyUnit ? t("stitchx.perServing", { qty, unit: qtyUnit }) : t("stitchx.perServingNone"))}
            </div>
            <p className="font-body text-body-sm text-on-surface-variant pt-gutter-xs">{explain}</p>
          </div>
        </article>
      </section>

      {scan.pack && <PackTextView pack={scan.pack} />}

      {scan.basisFixed && pending.awaiting.length > 0 && (
        <Banner tone="warning" icon="fact_check" title={t("capture.basisFixed.title")}>
          <p>{t("capture.basisFixed.body")}</p>
        </Banner>
      )}
      {columnConflict && (
        <Banner
          tone="warning"
          icon="view_column"
          title={t("stitchx.pickColumnTitle")}
          actions={
            <>
              <button type="button" onClick={() => onColumn("per_serving")} className={SK.pillOutline}>
                {t("basis.per_serving_short")}
              </button>
              <button type="button" onClick={() => onColumn("per_100g")} className={SK.pillOutline}>
                {t("basis.per_100g")}
              </button>
            </>
          }
        >
          <p>{t("scan.pickColumn")}</p>
        </Banner>
      )}

      <section aria-labelledby="nutrition-heading" className={SK.section}>
        <div className={SK.head}>
          <h2 id="nutrition-heading" className={SK.h2}>
            {s("nutTableTitle")}
          </h2>
          <span className="font-label text-label-sm text-on-surface-variant">{s("tapToEditHint")}</span>
        </div>
        <article className="bg-surface-container-lowest border border-outline-variant rounded-xl shadow-sm overflow-hidden">
          <ul className="divide-y divide-outline-variant">
            {shownRows.map((r, i) => (
              <Row
                key={r.id ?? `${r.nutrientId}-${r.basis}-${i}`}
                r={r}
                view={view}
                label={shownRows.filter((x) => x.nutrientId === r.nutrientId).length > 1 ? `${nutrientName(r.nutrientId)} (${basisLabel(r)})` : nutrientName(r.nutrientId)}
                verify={results.find((x) => x.kind === "nutrient" && x.nutrientId === r.nutrientId)?.status}
                onSave={(c) => onCorrect(r, c)}
              />
            ))}
          </ul>
        </article>
        {isLocal && <p className="font-body text-body-sm text-on-surface-variant">{t("scan.localOnly")}</p>}
        {pending.needsReview.length > 0 && <p className="font-label text-label-md text-error">{t("scan.needsReviewNote", { n: pending.needsReview.length })}</p>}
      </section>

      <SourceCompare scan={scan} />

      <InfoNote label={s("trustVerify")} icon="verified_user">
        <div className="flex flex-col gap-gutter-xs">
          <p className="font-label text-label-md text-on-surface">{photo ? s("trustSource") : t("stitchx.sourceLine", { source: nutrients[0] ? sourceLabel(nutrients[0].source) : "—" })}</p>
          {photo && <p>{s("trustExtractor")}</p>}
          <p>{s("trustVerify")}</p>
        </div>
      </InfoNote>

      {shareable && pending.awaiting.length > 0 && (
        <p className="font-body text-body-sm text-on-surface-variant">{t("capture.shareNotice")}</p>
      )}
      {shareNote && (
        <p role="status" className="font-body text-body-sm text-on-surface-variant">
          {shareNote}
        </p>
      )}
      <div className={SK.actions}>
        <button type="button" disabled={pending.awaiting.length === 0} onClick={() => void confirmAndShare()} className={SK.primary}>
          <Sym name="check_circle" className="text-[20px]" />
          <span>{s("confirmBtn")}</span>
        </button>
        <button type="button" onClick={() => setEditingProduct(true)} className={SK.secondary}>
          <span>{s("editProdBtn")}</span>
        </button>
        <button type="button" onClick={onRetake} className={SK.textLink}>
          {s("retakeTextBtn")}
        </button>
        {nutrients.length > 0 && <ProductActions scan={scan} portion={defaultPortion(nutrients)} />}
      </div>
    </>
  );
}
