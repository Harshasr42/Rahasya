"use client";
// Screen 1 — Scan & Confirm (doc 02 §2). States: idle, client check failed, extracting, LLM retake, partial,
// repeated failure, extraction failed, rows. Nothing is auto-confirmed; nothing is invented.
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppState";
import { ConcernLink } from "@/components/ConcernLink";
import { ManualEntry, type ManualPayload } from "@/components/ManualEntry";
import { NutrientRow, type Correction } from "@/components/NutrientRow";
import { RahasyaConnect } from "@/components/RahasyaConnect";
import { Turnstile, type TurnstileHandle } from "@/components/Turnstile";
import { Alert, Button, ErrorState, Expander, Header, Page } from "@/components/ui";
import { IconCamera, IconCheck, IconChevron, IconPencil, IconUpload } from "@/components/icons";
import { api, ApiError, hasSession, liveConfigured, signInAnonymously } from "@/lib/browser";
import { prepareImage } from "@/lib/camera";
import { t } from "@/lib/i18n";
import { QUALITY_V1, type QualityIssue } from "@/lib/quality";
import { FIXTURES, isFixtureName } from "@/fixtures";
import { applyCorrection, confirmRecord } from "@/nutrition/provenance";
import { pickColumn, validateRecords } from "@/nutrition/validate";
import type { ExtractResult } from "@/types/catalogue";
import type { NutrientRecord } from "@/types/nutrition";
import { isEssential } from "@/nutrition/essentials";
import { canOpenResult, pendingRows } from "@/lib/productView";
import { checkBarcode, cleanCode } from "@/products/barcode";
import { matchProduct } from "@/lib/match";
import { LabelVerification } from "@/components/LabelVerification";

type Phase =
  | { k: "idle" }
  | { k: "checking" }
  | { k: "retake"; hint: string | null }
  | { k: "extracting" }
  | { k: "failed"; message: string }
  | { k: "rows" }
  | { k: "manual" };

type ScanPayload = { status: "ok"; scanId: string; product: NonNullable<ReturnType<typeof useApp>["data"]["scan"]>["product"]; nutrients: NutrientRecord[] };

const HINT: Record<QualityIssue | "no_table" | "tilted", string> = {
  blur: "scan.hint.blur",
  dark: "scan.hint.dark",
  glare: "scan.hint.glare",
  resolution: "scan.hint.resolution",
  tilted: "scan.hint.tilted",
  no_table: "scan.hint.no_table",
};
const hintFor = (issues: string[]) => {
  const k = issues.find((i) => i in HINT) as keyof typeof HINT | undefined;
  return k ? t(HINT[k]) : null;
};

export function ScanScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const { data, update, reset, ready } = useApp();
  const fixtureParam = params.get("fixture");
  const fixture = isFixtureName(fixtureParam) ? fixtureParam : null;
  const isSample = data.mode?.kind === "fixture";
  /** Arrived from a barcode no database knows: the label read is tied to that barcode. */
  const fromBarcode = cleanCode(params.get("barcode") ?? "");
  const linkedBarcode = checkBarcode(fromBarcode).kind === "gtin" || checkBarcode(fromBarcode).kind === "store_internal" ? fromBarcode : null;
  /** Checking a database record against this packet (Smart Label Verification). */
  const verifyRef = params.get("verify") === "1" && data.verifyRef?.product.barcode === fromBarcode ? data.verifyRef : null;

  const [rawPhase, setPhase] = useState<Phase>(params.get("manual") === "1" ? { k: "manual" } : { k: "idle" });
  /** A failed save/confirm/correct is explained in words, never thrown as an unhandled rejection. */
  const [actionError, setActionError] = useState<string | null>(null);
  // The review rows follow the current scan (derived, not synced by an effect).
  // Only a package photo / manual entry is reviewed here. An external (OFF) or catalogue product held in state is not
  // shown as review rows: photographing its label starts a fresh capture that replaces it.
  const review = data.scan && data.scan.product.dataSource !== "open_food_facts" && data.scan.product.dataSource !== "catalogue" ? data.scan : null;
  const phase: Phase = review && rawPhase.k === "idle" ? { k: "rows" } : !review && rawPhase.k === "rows" ? { k: "idle" } : rawPhase;
  const [token, setToken] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [turnstileError, setTurnstileError] = useState(false);
  const [concernOpen, setConcernOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const turnstile = useRef<TurnstileHandle>(null);
  const abort = useRef<AbortController | null>(null);

  // Mode follows the URL: ?fixture= → sample data; otherwise live.
  useEffect(() => {
    if (!ready) return;
    if (fixture && (data.mode?.kind !== "fixture" || data.mode.name !== fixture)) reset({ kind: "fixture", name: fixture });
    else if (!fixture && data.mode?.kind !== "live") reset({ kind: "live" });
  }, [ready, fixture, data.mode, reset]);

  useEffect(() => {
    if (!fixture && liveConfigured()) hasSession().then(setSignedIn);
  }, [fixture]);

  // Anonymous sign-in uses the first Turnstile token; later tokens are for /api/extract (single-use).
  const onToken = useCallback(
    async (tk: string | null) => {
      if (tk && !signedIn) {
        const r = await signInAnonymously(tk);
        setSignedIn(r.ok);
        turnstile.current?.reset();
        return;
      }
      setToken(tk);
    },
    [signedIn],
  );

  const setScan = (p: ScanPayload) =>
    update({
      scan: {
        scanId: p.scanId,
        product: { ...p.product, barcode: p.product.barcode ?? linkedBarcode },
        nutrients: p.nutrients,
        // Arrived here from a barcode the community database did not know: say so (the values stay the packet's own).
        ...(verifyRef
          ? { match: matchProduct({ barcode: linkedBarcode, ...p.product }, { id: verifyRef.scanId, ...verifyRef.product }, true) }
          : linkedBarcode && checkBarcode(linkedBarcode).kind === "gtin"
            ? { match: matchProduct({ barcode: linkedBarcode, ...p.product }, null, true) }
            : {}),
      },
      portions: {},
    });

  /** Run a server action; on failure keep the user's work and say what happened in plain words. */
  async function guarded(fn: () => Promise<void>) {
    setActionError(null);
    try {
      await fn();
    } catch (e) {
      setActionError(e instanceof ApiError && e.status === 429 ? t("lookup.rateLimited") : typeof navigator !== "undefined" && navigator.onLine === false ? t("app.offline") : t("scan.actionFailed"));
    }
  }

  function applyResult(r: ExtractResult) {
    if (r.status === "retake") {
      update((d) => ({ retakes: d.retakes + 1 }));
      setPhase({ k: "retake", hint: hintFor(r.issues) });
      return;
    }
    setScan(r as ScanPayload);
    setPhase({ k: "rows" });
  }

  function loadFixture() {
    if (!fixture) return;
    applyResult(structuredClone(FIXTURES[fixture]));
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setPhase({ k: "checking" });
    let prepared;
    try {
      prepared = await prepareImage(file);
    } catch {
      setPhase({ k: "retake", hint: null });
      return;
    }
    if (prepared.issues.length) {
      update((d) => ({ retakes: d.retakes + 1 }));
      setPhase({ k: "retake", hint: hintFor(prepared.issues) });
      return;
    }
    if (!token) {
      setPhase({ k: "failed", message: t("scan.extractFailed") });
      return;
    }
    setPhase({ k: "extracting" });
    abort.current = new AbortController();
    const form = new FormData();
    form.set("image", prepared.blob, "label.jpg");
    form.set("turnstileToken", token);
    form.set("idempotencyKey", crypto.randomUUID());
    form.set("qualityVersion", QUALITY_V1.version);
    try {
      const r = await api<ExtractResult>("/api/extract", { method: "POST", body: form, signal: abort.current.signal });
      applyResult(r);
    } catch (e) {
      if ((e as Error).name === "AbortError") setPhase({ k: "idle" });
      else {
        update((d) => ({ retakes: d.retakes + 1 }));
        setPhase({ k: "failed", message: e instanceof ApiError && e.status === 429 ? e.message : t("scan.extractFailed") });
      }
    } finally {
      turnstile.current?.reset();
    }
  }

  const nutrients = review?.nutrients ?? [];
  const isLocal = !!review?.scanId.startsWith("local:");
  const columnConflict = validateRecords(nutrients.filter((n) => n.extractionState !== "corrected_by_user" && n.extractionState !== "user_confirmed")).columnConflict;
  const pending = pendingRows(nutrients);
  const anyNeedsReview = pending.needsReview.length > 0;
  const anyAwaiting = pending.awaiting.length > 0;
  // Field-level: the result opens once at least one value is confirmed; anything unconfirmed stays out of the maths.
  const canContinue = canOpenResult(nutrients);
  const essentialRows = nutrients.filter((n) => isEssential(n.nutrientId));
  const otherRows = nutrients.filter((n) => !isEssential(n.nutrientId));

  const replaceNutrients = (next: NutrientRecord[]) => update((d) => (d.scan ? { scan: { ...d.scan, nutrients: next } } : {}));

  async function correct(r: NutrientRecord, c: Correction) {
    if (isSample || isLocal) {
      replaceNutrients(validateAfterUserChange(nutrients.map((n) => (n === r ? applyCorrection(n, c) : n))));
      return;
    }
    await guarded(async () => {
      const res = await api<{ nutrient: NutrientRecord }>(`/api/scans/${review!.scanId}/nutrients/${r.id}`, { method: "PATCH", body: JSON.stringify(c) });
      replaceNutrients(nutrients.map((n) => (n.id === r.id ? res.nutrient : n)));
    });
  }

  async function confirm(ids: NutrientRecord[]) {
    if (isSample || isLocal) {
      replaceNutrients(nutrients.map((n) => (ids.includes(n) ? confirmRecord(n) : n)));
      return;
    }
    await guarded(async () => {
      const res = await api<ScanPayload>(`/api/scans/${review!.scanId}/confirm`, { method: "POST", body: JSON.stringify({ nutrientIds: ids.map((n) => n.id) }) });
      replaceNutrients(res.nutrients);
    });
  }

  async function chooseColumn(keep: "per_serving" | "per_100g") {
    if (isSample || isLocal) {
      replaceNutrients(pickColumn(nutrients, keep));
      return;
    }
    await guarded(async () => {
      const res = await api<ScanPayload>(`/api/scans/${review!.scanId}/column`, { method: "POST", body: JSON.stringify({ keep }) });
      replaceNutrients(res.nutrients);
    });
  }

  async function saveManual(m: ManualPayload) {
    // Sample mode, or live without a server session (e.g. sign-in unavailable on this host): the entry is kept on this
    // device only, labelled as typed by the user. Nothing is published anywhere.
    if (isSample || !signedIn) {
      const now = new Date().toISOString();
      const id = isSample ? "manual-sample" : `local:${crypto.randomUUID()}`;
      const recs: NutrientRecord[] = m.nutrients.map((n) => ({
        ...n,
        servingQty: m.product.servingQty,
        servingUnit: m.product.servingUnit,
        netQty: m.product.netQty,
        netUnit: m.product.netUnit,
        piecesPerServing: m.product.piecesPerServing,
        pieceWeight: null,
        normalised: null,
        source: "user_entry",
        extractionState: "user_confirmed",
        evidenceStatus: "user_confirmed_against_package",
        unavailableReason: null,
        productId: id,
        variantId: id,
        capturedAt: now,
      }));
      setScan({ status: "ok", scanId: id, product: { ...m.product, dataSource: "manual" }, nutrients: validateRecords(recs).records });
      setPhase({ k: "rows" });
      return;
    }
    await guarded(async () => {
      setScan(await api<ScanPayload>("/api/scans", { method: "POST", body: JSON.stringify(m) }));
      setPhase({ k: "rows" });
    });
  }

  const liveUnavailable = !fixture && !liveConfigured();
  const repeated = data.retakes >= 2;

  return (
    <>
      <Header sample={isSample} back={{ href: "/", label: t("tabs.scan") }} />
      <Page className={phase.k === "rows" ? "pb-[calc(var(--nav-h)+6rem)]" : ""}>
        <h1 className="text-[2rem] font-semibold leading-tight">{t("scan.title")}</h1>
        {linkedBarcode && <p className="mt-1 break-words text-[15px] text-ink-2">{t("scan.forBarcode", { code: linkedBarcode })}</p>}

        {(liveUnavailable || turnstileError) && phase.k !== "manual" && phase.k !== "rows" && (
          <div className="mt-3">
            <ErrorState title={t("scan.photoUnavailable")} body={t("scan.photoUnavailableNote")}>
              <Button variant="secondary" onClick={() => setPhase({ k: "manual" })}>
                <IconPencil size={18} /> {t("scan.enterManually")}
              </Button>
            </ErrorState>
          </div>
        )}
        {actionError && (
          <div className="mt-3">
            <Alert>{actionError}</Alert>
          </div>
        )}

        {!fixture && liveConfigured() && (
          <div className={signedIn && phase.k !== "idle" && phase.k !== "retake" && phase.k !== "failed" ? "hidden" : "mt-3"}>
            <Turnstile ref={turnstile} onToken={onToken} onError={() => setTurnstileError(true)} />
          </div>
        )}

        {(phase.k === "idle" || phase.k === "retake" || phase.k === "failed") && (
          <section className="mt-4 space-y-4">
            {phase.k === "retake" && (
              <Alert>
                <p>{t("scan.retakeMessage")}</p>
                {phase.hint && <p className="mt-2 font-bold">{phase.hint}</p>}
              </Alert>
            )}
            {phase.k === "failed" && (
              <Alert>
                <p>{phase.message}</p>
              </Alert>
            )}
            {!fixture && <input ref={fileInput} type="file" accept="image/*" capture="environment" className="sr-only" aria-label={t("scan.camera")} tabIndex={-1} onChange={(e) => onFile(e.target.files?.[0])} />}
            <button
              type="button"
              disabled={!fixture && (!signedIn || !token)}
              onClick={() => (fixture ? loadFixture() : fileInput.current?.click())}
              className="pressable group relative grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-2xl border border-line bg-black text-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Viewfinder />
              <span className="relative z-10 flex flex-col items-center gap-3 px-6 text-center">
                <span className="grid size-20 place-items-center rounded-full bg-primary shadow-[var(--shadow-lift)] transition-transform duration-200 group-hover:scale-105">
                  <IconCamera size={36} />
                </span>
                <span className="text-xl font-extrabold">{phase.k === "retake" ? t("scan.retake") : phase.k === "failed" ? t("scan.retry") : t("scan.camera")}</span>
                <span className="text-[15px] text-white/80">{!fixture && (!signedIn || !token) && !turnstileError && !liveUnavailable ? t("scan.gettingReady") : t("scan.overlay")}</span>
              </span>
            </button>
            <div className="grid gap-2 sm:grid-cols-2">
              {repeated && !fixture && (
                <Button variant="secondary" onClick={() => fileInput.current?.click()} disabled={!token}>
                  <IconUpload size={18} />
                  {t("scan.upload")}
                </Button>
              )}
              <Button variant="secondary" onClick={() => setPhase({ k: "manual" })}>
                <IconPencil size={18} />
                {t("scan.enterManually")}
              </Button>
            </div>
            <p className="text-[15px] text-ink-2">{t("scan.photoNotice")}</p>
          </section>
        )}

        {(phase.k === "checking" || phase.k === "extracting") && (
          <section className="mt-4 space-y-4" aria-live="polite">
            <div className="relative grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-2xl bg-black text-white">
              <Viewfinder />
              <div className="beam" />
              <p className="relative z-10 text-xl font-extrabold">{t("scan.reading")}</p>
            </div>
            <div className="space-y-2" aria-hidden="true">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="skeleton h-12 rounded-xl" style={{ animationDelay: `${i * 120}ms` }} />
              ))}
            </div>
            {phase.k === "extracting" && (
              <Button variant="secondary" onClick={() => abort.current?.abort()} className="w-full">
                {t("scan.cancel")}
              </Button>
            )}
          </section>
        )}

        {phase.k === "manual" && <ManualEntry onSubmit={saveManual} onCancel={() => setPhase({ k: "idle" })} />}

        {phase.k === "rows" && review && (
          <section className="mt-4">
            {verifyRef && (
              <LabelVerification
                reference={verifyRef}
                label={review}
                onConfirm={(rows) => confirm(rows)}
                onRetake={() => {
                  update({ scan: null });
                  setPhase({ k: "idle" });
                }}
                onDone={(product) => {
                  update({ scan: product, verifyRef: null, portions: {} });
                  router.push("/product");
                }}
              />
            )}
            {columnConflict && (
              <div className="mb-4">
                <Alert>
                  <p>{t("scan.pickColumn")}</p>
                  <div className="mt-2 flex gap-2">
                    <Button variant="secondary" onClick={() => chooseColumn("per_serving")}>
                      {t("basis.per_serving_short")}
                    </Button>
                    <Button variant="secondary" onClick={() => chooseColumn("per_100g")}>
                      {t("basis.per_100g")}
                    </Button>
                  </div>
                </Alert>
              </div>
            )}
            <div className="rise overflow-hidden rounded-xl border border-line bg-surface">
              <div className="border-b border-line px-4 pb-2 pt-3">
                <h2 className="text-xl font-semibold">{t("scan.panelTitle")}</h2>
                <p className="text-[15px] text-ink-2">
                  {[review.product.brand, review.product.name, review.product.variant].filter(Boolean).join(" · ") || t("scan.productNotOnPhoto")}
                </p>
              </div>
              <ul>
                {essentialRows.map((r, i) => (
                  <NutrientRow key={r.id ?? `${r.nutrientId}-${r.basis}-${i}`} r={r} onSave={(c) => correct(r, c)} onConfirm={() => confirm([r])} />
                ))}
              </ul>
              {otherRows.length > 0 && (
                <Expander label={t("scan.moreValues", { n: otherRows.length })} className="border-t border-line px-4">
                  <ul className="-mx-4">
                    {otherRows.map((r, i) => (
                      <NutrientRow key={r.id ?? `${r.nutrientId}-${r.basis}-${i}`} r={r} onSave={(c) => correct(r, c)} onConfirm={() => confirm([r])} />
                    ))}
                  </ul>
                </Expander>
              )}
            </div>
            {isLocal && <p className="mt-3 text-[15px] text-ink-2">{t("scan.localOnly")}</p>}
            {anyNeedsReview && <p className="mt-3 font-bold text-danger">{t("scan.needsReviewNote", { n: pending.needsReview.length })}</p>}
            <Button
              variant="ghost"
              className="mt-2"
              onClick={() => {
                update({ scan: null });
                setPhase({ k: "idle" });
              }}
            >
              {t("scan.retake")}
            </Button>
            <ConcernLink onOpenPanel={() => setConcernOpen(true)} />
          </section>
        )}
      </Page>
      {phase.k === "rows" && review && (
        <div className="fixed inset-x-0 bottom-[var(--nav-h)] z-30 border-t border-line bg-bg/95 px-4 py-3 backdrop-blur-md">
          <div className="mx-auto grid max-w-xl grid-cols-[1.4fr_1fr] gap-2">
            <Button variant="secondary" className="px-2 text-[15px] leading-tight" disabled={!anyAwaiting} onClick={() => confirm(pending.awaiting)}>
              <span className="flex items-center gap-1.5 text-left">
                <IconCheck size={18} className="shrink-0" />
                <span>{t("scan.confirmAll")}</span>
              </span>
            </Button>
            <Button disabled={!canContinue} onClick={() => router.push("/product")}>
              {t("scan.continue")}
              <IconChevron size={18} />
            </Button>
          </div>
        </div>
      )}
      {concernOpen && review && <RahasyaConnect scan={review} onClose={() => setConcernOpen(false)} onPreference={() => router.push("/choose")} />}
    </>
  );
}

/** After a user edit, re-run validation; user-confirmed or corrected rows keep their state. */
function validateAfterUserChange(rows: NutrientRecord[]): NutrientRecord[] {
  return validateRecords(rows).records;
}

/** Corner brackets of a camera viewfinder over a faint label grid. */
function Viewfinder() {
  const c = "corner absolute size-12 border-white/85";
  return (
    <span aria-hidden="true" className="absolute inset-0">
      <span className="absolute inset-0 opacity-[0.12] [background-image:repeating-linear-gradient(to_bottom,var(--color-bg)_0_1px,transparent_1px_34px)]" />
      <span className={`${c} left-5 top-5 rounded-tl-2xl border-l-4 border-t-4 origin-top-left`} />
      <span className={`${c} right-5 top-5 rounded-tr-2xl border-r-4 border-t-4 origin-top-right`} />
      <span className={`${c} bottom-5 left-5 rounded-bl-2xl border-b-4 border-l-4 origin-bottom-left`} />
      <span className={`${c} bottom-5 right-5 rounded-br-2xl border-b-4 border-r-4 origin-bottom-right`} />
    </span>
  );
}
