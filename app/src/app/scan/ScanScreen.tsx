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
import { IconCheck, IconChevron, IconPencil } from "@/components/icons";
import { PhotoSlots, type SlotView } from "@/components/PhotoSlots";
import { api, ApiError, hasSession, liveConfigured, signInAnonymously } from "@/lib/browser";
import { prepareImage, type PrepareFailure } from "@/lib/camera";
import * as photos from "@/lib/photoSession";
import { PHOTO_SLOTS, type PhotoSlot } from "@/lib/photoTypes";
import { buildPhotoEntry, type PhotoEntry } from "@/contracts";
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
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const targetSlot = useRef<PhotoSlot>("nutrition");
  const mounted = useRef(true);
  const entryRef = useRef<PhotoEntry | null>(null);
  const [slots, setSlots] = useState<Partial<Record<PhotoSlot, SlotView>>>({});
  const [slotErrors, setSlotErrors] = useState<Partial<Record<PhotoSlot, PrepareFailure>>>({});
  const [busySlot, setBusySlot] = useState<PhotoSlot | null>(null);
  const turnstile = useRef<TurnstileHandle>(null);
  const abort = useRef<AbortController | null>(null);

  // The photos live in memory for this screen only: leaving (or hiding) the page releases them and cancels any upload.
  useEffect(() => {
    mounted.current = true;
    const hide = () => photos.clear();
    window.addEventListener("pagehide", hide);
    return () => {
      mounted.current = false;
      window.removeEventListener("pagehide", hide);
      abort.current?.abort();
      photos.clear();
    };
  }, []);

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
    update({ entry: entryRef.current });
    setPhase({ k: "rows" });
  }

  function loadFixture() {
    if (!fixture) return;
    applyResult(structuredClone(FIXTURES[fixture]));
  }

  function openPicker(slot: PhotoSlot, how: "camera" | "gallery") {
    targetSlot.current = slot;
    (how === "camera" ? cameraInput : galleryInput).current?.click();
  }

  /** A photo was chosen for a slot: checked from its header, prepared, previewed. A refused file never replaces the current one. */
  async function onPick(file: File | undefined, slot: PhotoSlot) {
    if (!file) return;
    setBusySlot(slot);
    setSlotErrors((e) => ({ ...e, [slot]: undefined }));
    const r = await prepareImage(file);
    if (!mounted.current) return;
    setBusySlot(null);
    if (!r.ok) {
      setSlotErrors((e) => ({ ...e, [slot]: r.reason }));
      return;
    }
    const ref = photos.put(slot, file, r.blob);
    const url = photos.previewUrl(ref);
    if (!url) return;
    setSlots((s) => ({ ...s, [slot]: { ref, url, width: r.width, height: r.height, warnings: r.warnings, accepted: false } }));
    if (phase.k === "retake" || phase.k === "failed") setPhase({ k: "idle" });
  }
  function removePhoto(slot: PhotoSlot) {
    const v = slots[slot];
    if (v) photos.remove(v.ref);
    setSlots((s) => ({ ...s, [slot]: undefined }));
    setSlotErrors((e) => ({ ...e, [slot]: undefined }));
  }
  function resetPhotos() {
    photos.clear();
    setSlots({});
    setSlotErrors({});
    entryRef.current = null;
  }

  const photoSlots = PHOTO_SLOTS.filter((s) => slots[s]);
  const warningsPending = photoSlots.some((s) => slots[s]!.warnings.length > 0 && !slots[s]!.accepted);
  const canUsePhotos = !!slots.nutrition && !warningsPending && busySlot === null;

  /** "Use these photos": only now is anything sent. The entry (how the product came in) is recorded with the result. */
  async function submitPhotos() {
    const nut = slots.nutrition;
    const blob = nut ? photos.getPrepared(nut.ref) : null;
    if (!nut || !blob) {
      setPhase({ k: "failed", message: t("scan.photoGone") }); // e.g. the page was restored and the in-memory photo is gone
      setSlots({});
      return;
    }
    const entry = buildPhotoEntry(
      photoSlots.map((slot) => {
        const v = slots[slot]!;
        const original = photos.getOriginal(v.ref);
        const prepared = photos.getPrepared(v.ref);
        return {
          slot,
          localRef: v.ref,
          original: { type: (original?.type || "unknown").slice(0, 40), bytes: original?.size ?? 0 },
          prepared: { type: "image/jpeg" as const, bytes: prepared?.size ?? 0, width: v.width, height: v.height },
          qualityVersion: QUALITY_V1.version,
          warnings: v.warnings,
          userAcceptedWarnings: v.accepted,
        };
      }),
      linkedBarcode,
    );
    if (!entry) {
      setPhase({ k: "failed", message: t("scan.photoInvalid") });
      return;
    }
    entryRef.current = entry;
    if (fixture) return loadFixture(); // sample mode: nothing is read or sent; the recorded sample label is shown, labelled as a sample
    if (!token) {
      setPhase({ k: "failed", message: t("scan.notReadyYet") }); // the human check is still loading: not an extraction failure
      return;
    }
    setPhase({ k: "extracting" });
    abort.current = new AbortController();
    const form = new FormData();
    form.set("image", blob, "label.jpg");
    form.set("turnstileToken", token);
    form.set("idempotencyKey", crypto.randomUUID());
    form.set("qualityVersion", QUALITY_V1.version);
    try {
      const r = await api<ExtractResult>("/api/extract", { method: "POST", body: form, signal: abort.current.signal });
      if (mounted.current) applyResult(r);
    } catch (e) {
      if ((e as Error).name === "AbortError") {
        if (mounted.current) setPhase({ k: "idle" });
      } else if (mounted.current) {
        update((d) => ({ retakes: d.retakes + 1 }));
        // The photos stay on screen: retrying never needs them taken again.
        setPhase({ k: "failed", message: e instanceof ApiError && e.status === 429 ? e.message : typeof navigator !== "undefined" && navigator.onLine === false ? t("app.offline") : t("scan.extractFailed") });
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
            {(fixture || (!liveUnavailable && !turnstileError)) && (
              <>
                {/* Two inputs: the camera one forces the camera; the gallery one must NOT (a phone would reopen the camera). */}
                <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="sr-only" aria-label={t("scan.takePhoto")} tabIndex={-1} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void onPick(f, targetSlot.current); }} />
                <input ref={galleryInput} type="file" accept="image/*" className="sr-only" aria-label={t("scan.chooseGallery")} tabIndex={-1} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void onPick(f, targetSlot.current); }} />
                <p className="text-[15px] text-ink-2">{t("scan.slotsIntro")}</p>
                {fixture && <p className="text-[14px] font-bold text-ink-2">{t("scan.sampleNote")}</p>}
                <PhotoSlots slots={slots} errors={slotErrors} busy={busySlot} onPick={openPicker} onRemove={removePhoto} onAccept={(slot) => setSlots((s) => (s[slot] ? { ...s, [slot]: { ...s[slot]!, accepted: true } } : s))} />
                <Button className="w-full" disabled={!canUsePhotos || (!fixture && (!signedIn || !token))} onClick={() => void submitPhotos()}>
                  <IconCheck size={18} /> {t(!fixture && (!signedIn || !token) ? "scan.gettingReady" : "scan.usePhotos")}
                </Button>
                {!slots.nutrition && <p className="text-[14px] text-ink-3">{t("scan.nutritionNeeded")}</p>}
                {warningsPending && <p className="text-[14px] text-ink-3">{t("scan.decideWarnings")}</p>}
              </>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              <Button variant="secondary" onClick={() => setPhase({ k: "manual" })}>
                <IconPencil size={18} />
                {t("scan.enterManually")}
              </Button>
            </div>
            <p className="text-[15px] text-ink-2">{t("scan.photoNotice")}</p>
          </section>
        )}

        {phase.k === "extracting" && (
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
            <Button variant="secondary" onClick={() => abort.current?.abort()} className="w-full">
              {t("scan.cancel")}
            </Button>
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
                  resetPhotos();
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
                resetPhotos();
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
