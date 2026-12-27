"use client";
// Choose Better (Stitch choose_better/code.html). Alternatives come only from the deterministic engine over real
// records: Open Food Facts products through /api/products/compare, photographed labels through /api/alternatives.
// A trade-off or thin record is shown as such, never as a recommendation; nothing is invented when there is none.
import { apiUrl } from "@/lib/apiUrl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useApp, type CurrentProduct } from "@/components/AppState";
import { EvidenceStamp, Header, Page, Sym, ScreenLoader } from "@/components/ui";
import { Badge, Banner, nutrientName, ProductTile, SK } from "@/components/stitchKit";
import { SourceBadge } from "@/components/ComparisonView";
import { DataBasis } from "@/components/DataBasis";
import { WhyThis } from "@/components/WhyThis";
import { SignInGate } from "@/components/SignInGate";
import { api, ApiError } from "@/lib/browser";
import { t } from "@/lib/i18n";
import { SAMPLE_CATALOGUE } from "@/fixtures";
import { amountAt, availableGoals, findAlternatives, GOALS, type Candidate, type Goal, type RejectReason } from "@/nutrition/alternatives";
import { compareTwo } from "@/nutrition/compareTwo";
import { formatNutrient, type DisplayUnit } from "@/nutrition/format";
import { defaultChip, portionChips, portionToQuantity } from "@/nutrition/portion";
import { LOOKUP_ERROR, notThisPacket } from "@/lib/productView";
import { useResolvedProduct } from "@/lib/productName";
import { compareSide, sideFromProduct, sideFromScan, sideLabel } from "@/saved/build";
import type { Side, Snapshot } from "@/saved/snapshot";
import type { Coverage } from "@/lib/off/candidates";
import type { CatalogueProduct } from "@/types/catalogue";
import type { NutrientId, QtyUnit } from "@/types/nutrition";

const s = (k: string) => t(`stitch.chooseBetter.${k}`);
const CARD = "bg-surface-container-lowest border border-outline-variant rounded-xl p-gutter-lg shadow-sm flex flex-col gap-gutter-md";
const TILES: NutrientId[] = ["total_sugars", "protein", "sodium"];
/** Left out for reasons that say nothing about the product (other categories, other test data, the item itself). */
const SILENT = new Set(["category", "sample_mix", "E11_same_product"]);

interface Found {
  candidates: Candidate[];
  rejected: Partial<Record<RejectReason, number>>;
  coverage: Coverage[];
  basis?: QtyUnit;
  /** Why there is nothing to show, when it is not simply "nothing was better". */
  reason?: string;
}
type State = { k: "loading" } | { k: "done"; r: Found } | { k: "error"; message: string } | { k: "signin" };
type CompareBody = Omit<Found, "rejected"> & { rejected?: Found["rejected"]; needsIdentity?: boolean; error?: { code: string } };

const count = (list: { reason: RejectReason }[]) => list.reduce<Found["rejected"]>((n, x) => ({ ...n, [x.reason]: (n[x.reason] ?? 0) + 1 }), {});

export function ChooseScreen() {
  const { data, ready } = useApp();
  if (!ready) return <ScreenLoader />;
  return (
    <>
      <Header title={s("headerTitle")} sub={s("headerSub")} back={{ href: "/product", label: s("backDetailsBtn") }} />
      <Page pad={184}>
        {data.scan && notThisPacket(data.scan.product) ? (
          <Banner tone="primary" icon="info" title={t("compareHub.notComparable")} actions={<Link href={data.scan.product.barcode ? `/scan?barcode=${encodeURIComponent(data.scan.product.barcode)}` : "/scan"} className={SK.pillPrimary}>{t("product.photographToFill")}</Link>}>
            {t("product.noBetter")}
          </Banner>
        ) : data.scan ? (
          <Choose scan={data.scan} sample={data.mode?.kind === "fixture"} />
        ) : (
          <Banner tone="primary" icon="qr_code_scanner" title={t("compareHub.emptyTitle")} actions={<Link href="/scan" className={SK.pillPrimary}>{t("nav.scan")}</Link>}>
            {t("compareHub.emptyBody")}
          </Banner>
        )}
      </Page>
    </>
  );
}

function Choose({ scan, sample }: { scan: CurrentProduct; sample: boolean }) {
  const { data, update } = useApp();
  const router = useRouter();
  const ident = useResolvedProduct(scan.product)!;
  const goals = useMemo(() => availableGoals(scan.nutrients), [scan.nutrients]);
  const goal: Goal | null = goals.includes(data.goal) ? data.goal : (goals[0] ?? null);
  const community = scan.product.dataSource === "open_food_facts" && !!scan.product.barcode;
  const [categories, setCategories] = useState<string[]>([]);
  const category = community ? null : sample ? (data.category ?? "biscuits") : data.category;
  const [state, setState] = useState<State>({ k: "loading" });
  const [attempt, setAttempt] = useState(0);

  // The portion set on Calculate Portion (for whoever the check is for), else the label's own.
  const portion = useMemo((): { value: string; unit: QtyUnit } => {
    const ref = scan.nutrients.find((n) => n.declaredValue !== null) ?? scan.nutrients[0];
    const chosen = data.portions.quick ?? defaultChip(portionChips(scan.nutrients))?.portion;
    const q = ref && chosen ? portionToQuantity(chosen, ref) : null;
    return q && Number(q.value) > 0 ? q : { value: "100", unit: ref?.basis === "per_100ml" ? "ml" : "g" };
  }, [scan.nutrients, data.portions.quick]);
  const portionText = `${portion.value} ${portion.unit}`;

  useEffect(() => {
    if (community || sample) return;
    api<{ products: CatalogueProduct[] }>("/api/catalogue").then(
      (r) => setCategories([...new Set(r.products.map((p) => p.category))].sort()),
      () => setCategories([]),
    );
  }, [community, sample, attempt]);

  const { name, brand, variant } = ident;
  useEffect(() => {
    if (!goal || (!community && !category)) return;
    let cancelled = false;
    const ctrl = new AbortController();
    const done = (x: State) => void (!cancelled && setState(x));
    (async () => {
      done({ k: "loading" });
      try {
        if (community) {
          let body: CompareBody | null;
          if (sample) {
            const { sampleCompare } = await import("@/fixtures/sampleCompare");
            body = (await sampleCompare(scan.product, scan.nutrients, goal)) as CompareBody;
          } else {
            if (navigator.onLine === false) return done({ k: "error", message: LOOKUP_ERROR.offline.message });
            const res = await fetch(apiUrl("/api/products/compare"), {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ barcode: scan.product.barcode, goal, original: { name, brand, variant } }),
              signal: ctrl.signal,
            });
            body = (await res.json().catch(() => null)) as CompareBody | null;
            if (!res.ok || !body) return done({ k: "error", message: LOOKUP_ERROR[body?.error?.code ?? ""]?.message ?? "lookup.unavailable" });
          }
          return done({ k: "done", r: { candidates: body.candidates, rejected: body.rejected ?? {}, coverage: body.coverage, basis: body.basis, reason: body.needsIdentity ? "needs_identity" : body.reason } });
        }
        const r = sample
          ? findAlternatives({ original: { id: scan.scanId, name: scan.product.name, brand: scan.product.brand, variant: scan.product.variant, category, nutrients: scan.nutrients, isSample: true }, catalogue: SAMPLE_CATALOGUE, goal, portion })
          : await api<ReturnType<typeof findAlternatives>>("/api/alternatives", { method: "POST", body: JSON.stringify({ scanId: scan.scanId, category, goal, portion }) });
        done({
          k: "done",
          r: { candidates: r.status === "ok" ? r.candidates : [], rejected: count(r.rejected), coverage: [], reason: r.status === "none" ? (r.needsIdentity ? "needs_identity" : r.identityMismatch ? "identity_mismatch" : undefined) : undefined },
        });
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        done(e instanceof ApiError && e.status === 401 ? { k: "signin" } : { k: "error", message: "app.errorGeneric" });
      }
    })();
    return () => {
      cancelled = true;
      ctrl.abort();
    };
  }, [community, sample, category, goal, scan, name, brand, variant, portion, attempt]);

  const original: Side = useMemo(() => {
    const side = sideFromScan(scan, { name, brand });
    return side.categories.length || !category ? side : { ...side, categories: [category] };
  }, [scan, name, brand, category]);

  const open = (c: Candidate) => {
    const snapshot: Snapshot = { v: 1, sample: false, goal: goal!, portion, original, alternative: sideFromProduct(c.product) };
    update({ comparison: { snapshot, from: "choose" }, pickingSlot: null });
    router.push("/compare");
  };

  const r = state.k === "done" ? state.r : null;
  const waiting = !community && !category;
  const left = Object.entries(r?.rejected ?? {}).filter(([k]) => !SILENT.has(k)) as [RejectReason, number][];
  const cov = r?.coverage[r.coverage.length - 1];

  return (
    <>
      <section aria-labelledby="current-heading" className={SK.section}>
        <h2 id="current-heading" className={SK.h2}>{s("currentProdTitle")}</h2>
        <article className={CARD}>
          <div className="flex items-center gap-gutter-md">
            <ProductTile />
            <div className="flex-1 min-w-0 flex flex-col gap-gutter-xs">
              {ident.brand && <p className="font-label text-label-sm text-on-surface-variant">{ident.brand}</p>}
              <h3 className="font-headline text-title-md text-on-surface text-pretty break-words">{ident.label}</h3>
              <div className="flex flex-wrap items-center gap-gutter-xs">
                <SourceBadge side={original} />
                <span className="px-gutter-sm py-gutter-xs rounded-full bg-surface-container-low border border-outline-variant font-label text-label-sm text-on-surface-variant tabular-nums">{t("compare3.portion", { portion: portionText })}</span>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-gutter-sm pt-gutter-sm border-t border-outline-variant">
            {TILES.map((id) => {
              const a = amountAt(scan.nutrients, id, portion);
              return (
                <div key={id} className="rounded-lg bg-surface-container-low p-gutter-sm text-center">
                  <p className="font-body text-label-sm text-on-surface-variant">{nutrientName(id)}</p>
                  <p className="font-headline text-title-md text-on-surface tabular-nums">{typeof a === "string" ? t("stitchx.unavailable") : formatNutrient(a.value, a.unit as DisplayUnit)}</p>
                </div>
              );
            })}
          </div>
        </article>
      </section>

      {!goal ? (
        <Banner tone="warning" icon="help_outline" title={t("choose.noGoals")} actions={<Link href="/scan" className={SK.pillPrimary}>{t("trust.photo")}</Link>} />
      ) : (
        <section aria-labelledby="focus-heading" className={SK.section}>
          <div>
            <h2 id="focus-heading" className={SK.h2}>{s("focusTitle")}</h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              {category ? t("compare3.focusSubCategory", { category: category.replace(/-/g, " "), portion: portionText }) : t("compare3.focusSub", { portion: portionText })}
            </p>
          </div>
          <div className="flex flex-wrap gap-gutter-xs" role="radiogroup" aria-labelledby="focus-heading">
            {GOALS.filter((g) => goals.includes(g)).map((g) => (
              <button
                key={g}
                type="button"
                role="radio"
                aria-checked={g === goal}
                onClick={() => update({ goal: g })}
                className={`px-gutter-md py-gutter-xs rounded-full font-label text-label-sm transition-colors duration-state-change ${g === goal ? "bg-primary text-on-primary" : "bg-surface-container-lowest border border-outline-variant text-on-surface"}`}
              >
                {t(`choose.goal_${g}`)}
              </button>
            ))}
          </div>
          {!community && (
            <label className="font-label text-label-md text-on-surface">
              {t("choose.category")}
              <select className={`${SK.input} mt-gutter-xs block`} value={category ?? ""} onChange={(e) => update({ category: e.target.value || null })}>
                <option value="">—</option>
                {(sample ? [...new Set(SAMPLE_CATALOGUE.map((p) => p.category))].sort() : categories).map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          )}
        </section>
      )}

      {goal && !waiting && (
        <section aria-labelledby="alt-heading" className={SK.section} aria-live="polite">
          <div className={SK.head}>
            <h2 id="alt-heading" className={SK.h2}>{s("altTitle")}</h2>
            {r && <Badge tone="primary">{t("compare3.found", { n: r.candidates.length })}</Badge>}
          </div>
          {state.k === "loading" && (
            <div role="status" className={CARD}>
              <p className="font-body text-body-md text-on-surface">{t("choose.searching")}</p>
              <div className="skeleton h-16 rounded-lg" />
            </div>
          )}
          {state.k === "error" && (
            <Banner tone="warning" icon="cloud_off" title={t(state.message)} actions={<button type="button" className={SK.pillPrimary} onClick={() => setAttempt((n) => n + 1)}>{t("app.retry")}</button>} />
          )}
          {state.k === "signin" && <SignInGate onSignedIn={() => setAttempt((n) => n + 1)} />}

          {r && r.candidates.length > 0 && !r.candidates.some((c) => c.assessment.eligible) && (
            <Banner tone="warning" icon="balance" title={t("verdict.noneEligible")}>{t("verdict.closest")}</Banner>
          )}
          <ul className="flex flex-col gap-gutter-md">
            {r?.candidates.map((c) => {
              const alt = sideFromProduct(c.product);
              const cmp = compareTwo(compareSide(original), compareSide(alt), false, portion);
              const v = cmp.status === "ok" ? cmp.amounts[goal] : undefined;
              const unit = cmp.status === "ok" ? `${cmp.portion} ${cmp.unit}` : portionText;
              const diff = v?.a && v.b ? Number((v.b.n - v.a.n).toFixed(1)) : null;
              return (
                <li key={c.product.id} className={CARD}>
                  <div className="flex items-center gap-gutter-md">
                    <ProductTile />
                    <div className="flex-1 min-w-0 flex flex-col gap-gutter-xs">
                      <p className="font-label text-label-sm text-on-surface-variant">{[c.product.brand, unit].filter(Boolean).join(" · ")}</p>
                      <h3 className="font-headline text-title-md text-on-surface text-pretty break-words">{alt.name ?? sideLabel(alt)}</h3>
                      <div className="flex flex-wrap items-center gap-gutter-xs">
                        <SourceBadge side={alt} short />
                        <Badge tone="neutral">{t("compare3.coverage", { n: GOALS.filter((g) => alt.nutrients.some((x) => x.nutrientId === g && x.declaredValue !== null)).length, of: GOALS.length })}</Badge>
                        {!c.assessment.eligible && <Badge tone="warning" icon="balance">{t(c.assessment.class === "MIXED_NUTRITIONAL_TRADE_OFF" ? "compare3.tradeOffOnly" : "compare3.notRecommended")}</Badge>}
                      </div>
                    </div>
                  </div>
                  {c.tradeOffs.length > 0 && (
                    <p className="font-body text-body-sm text-on-surface">
                      {c.tradeOffs.map((x) => t(x.nutrientId === "protein" || x.nutrientId === "fibre" ? "choose.tradeOffLower" : "choose.tradeOff", { nutrient: nutrientName(x.nutrientId).toLowerCase() })).join(" · ")}
                    </p>
                  )}
                  <div className="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-outline-variant">
                    <div>
                      <p className="font-body text-body-sm text-on-surface-variant">{`${nutrientName(goal)} (${unit})`}</p>
                      <p className="font-headline text-title-md text-on-surface tabular-nums">
                        {v?.b?.text ?? t("stitchx.unavailable")}
                        {diff !== null && v?.a && <span className="font-label text-label-sm text-primary">{` (${diff > 0 ? "+" : ""}${diff} ${v.a.unit} ${t("compare3.vsCurrent")})`}</span>}
                      </p>
                    </div>
                    <button type="button" onClick={() => open(c)} className={`${SK.pillPrimary} shrink-0`}>
                      {t("stitch.savedAlternatives.viewCompBtn")}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          {r && r.candidates.length === 0 && (
            <div role="status" className="bg-surface-container-lowest border border-outline-variant rounded-xl p-gutter-xl shadow-sm flex flex-col items-center text-center gap-gutter-sm">
              <div className="w-12 h-12 rounded-full bg-surface-container-low text-on-surface-variant flex items-center justify-center">
                <Sym name="balance" className="text-[24px]" />
              </div>
              <h3 className="font-headline text-title-md text-on-surface">{s("noAltTitle")}</h3>
              <p className="font-body text-body-sm text-on-surface-variant text-pretty max-w-[290px]">
                {t(r.reason === "needs_identity" ? "compare3.needsIdentity" : r.reason === "identity_mismatch" ? "compare3.identityMismatch" : r.reason === "no_category" ? "choose.noneNoCategory" : "choose.none")}
              </p>
              {r.reason === "needs_identity" && (
                <Link href={community ? "/product" : "/scan?review=1"} className={SK.pillPrimary}>
                  {t("compare3.confirmProduct")}
                </Link>
              )}
            </div>
          )}
          {left.length > 0 && (
            <div className="font-body text-body-sm text-on-surface-variant">
              <p className="font-label text-label-md text-on-surface">{t("compare3.leftOut")}</p>
              <ul>
                {left.map(([reason, n]) => (
                  <li key={reason}>{`${t(`compare3.reject.${reason}`)} (${n})`}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {community && r && cov && goal && (
        <section className={SK.section}>
          {r.candidates.length > 0 && <EvidenceStamp status="external_community" />}
          <DataBasis cov={cov} category={cov.categoryTag.replace(/^en:/, "").replace(/-/g, " ")} ident={ident} match={scan.match} />
          {r.candidates[0] && <WhyThis coverage={r.coverage} basis={r.basis ?? "g"} goal={goal} best={r.candidates[0]} rank={1} total={r.candidates.length} />}
          <p className="font-body text-body-sm text-on-surface-variant">
            {t("choose.indiaListed")} {t("choose.checkPack")}
          </p>
        </section>
      )}

      <div className={SK.actions}>
        <Link href="/scan" className={SK.primary}>
          <Sym name="qr_code_scanner" className="text-[20px]" />
          {s("compareAnotherBtn")}
        </Link>
        <Link href="/product" className={SK.secondary}>
          {s("backDetailsBtn")}
        </Link>
      </div>
    </>
  );
}
