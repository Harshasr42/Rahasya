"use client";
// Screen 1 — Scan & Confirm (doc 02 §2). States: idle, client check failed, extracting, LLM retake, partial,
// repeated failure, extraction failed, rows. Nothing is auto-confirmed; nothing is invented.
import { fixtureParam } from "@/fixtures/gate";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppState";
import { ManualEntry, type ManualPayload } from "@/components/ManualEntry";
import type { Correction } from "@/components/NutrientRow";
import { Turnstile, type TurnstileHandle } from "@/components/Turnstile";
import { Header, Page } from "@/components/ui";
import { Banner, SK } from "@/components/stitchKit";
import type { SlotView } from "@/components/PhotoSlots";
import { ScanFoodHome, ScanHelpButton } from "./ScanFoodHome";
import { ReviewLabel } from "./ReviewLabel";
import { ReviewDetails } from "./ReviewDetails";
import { bakeEdit, nextRotation, type Rect, type Rotation } from "@/lib/imageEdit";
import { api, ApiError, hasSession, liveConfigured, signInAnonymously } from "@/lib/browser";
import { prepareImage, type PrepareFailure } from "@/lib/camera";
import * as photos from "@/lib/photoSession";
import { PHOTO_SLOTS, type PhotoSlot } from "@/lib/photoTypes";
import { buildPhotoEntry, type PackText, type PhotoEntry } from "@/contracts";
import { t } from "@/lib/i18n";
import { QUALITY_V1, type QualityIssue } from "@/lib/quality";
import { FIXTURES, isFixtureName } from "@/fixtures";
import { applyCorrection, confirmRecord } from "@/nutrition/provenance";
import { pickColumn, validateRecords } from "@/nutrition/validate";
import type { ExtractResult } from "@/types/catalogue";
import type { NutrientRecord } from "@/types/nutrition";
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

type ScanPayload = { status: "ok"; scanId: string; product: NonNullable<ReturnType<typeof useApp>["data"]["scan"]>["product"]; nutrients: NutrientRecord[]; pack?: PackText };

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
  const requested = fixtureParam(params);
  const fixture = isFixtureName(requested) ? requested : null;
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
  // The scan tab opens Scan Food; the review rows come back while values still wait for the user, or on ?review=1.
  const unfinished = !!review && (params.get("review") === "1" || !!verifyRef || pendingRows(review.nutrients).awaiting.length > 0 || pendingRows(review.nutrients).needsReview.length > 0);
  const phase: Phase = unfinished && rawPhase.k === "idle" ? { k: "rows" } : !review && rawPhase.k === "rows" ? { k: "idle" } : rawPhase;
  const [token, setToken] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [turnstileError, setTurnstileError] = useState(false);
  const [help, setHelp] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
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
        // T1: the packet's own ingredient list and statements feed the allergen, diet and label checks.
        ...(p.pack ? { pack: p.pack, ingredients: p.pack.ingredients } : {}),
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
  function resetPhotos() {
    photos.clear();
    setSlots({});
    setSlotErrors({});
    entryRef.current = null;
  }

  const photoSlots = PHOTO_SLOTS.filter((s) => slots[s]);

  /** Rotate / crop / re-check: the edited photo goes through the same checks as a new one, then replaces it. */
  async function editPhoto(rotation: Rotation, crop: Rect | null) {
    const v = slots.nutrition;
    const blob = v ? photos.getPrepared(v.ref) : null;
    if (!v || !blob) return;
    setBusySlot("nutrition");
    setEditError(null);
    try {
      const edited = rotation || crop ? await bakeEdit(blob, rotation, crop) : blob;
      const r = await prepareImage(new File([edited], "label.jpg", { type: "image/jpeg" }));
      if (!mounted.current) return;
      if (!r.ok) return setEditError(t(`scan.reject.${r.reason}`));
      const original = photos.getOriginal(v.ref) ?? blob;
      const ref = photos.put("nutrition", original as File, r.blob);
      const url = photos.previewUrl(ref);
      if (!url) return;
      photos.remove(v.ref);
      setSlots((s) => ({ ...s, nutrition: { ref, url, width: r.width, height: r.height, warnings: r.warnings, accepted: false } }));
    } catch {
      if (mounted.current) setEditError(t("stitchx.editFailed"));
    } finally {
      if (mounted.current) setBusySlot(null);
    }
  }

  /** "Extract Nutrition Information": only now is anything sent. The entry (how the product came in) is recorded with the result. */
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
          userAcceptedWarnings: v.warnings.length > 0, // they saw the quality card and pressed Extract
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
    // The ingredients and front photos go in the SAME request: one model call, one quota unit (T1).
    for (const [slot, field] of [["ingredients", "image_ingredients"], ["front", "image_front"]] as const) {
      const extra = slots[slot] ? photos.getPrepared(slots[slot]!.ref) : null;
      if (extra) form.set(field, extra, `${slot}.jpg`);
    }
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
  // Field-level: the result opens once at least one value is confirmed; anything unconfirmed stays out of the maths.
  const canContinue = canOpenResult(nutrients);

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
    setPhase({ k: "rows" }); // stay on the details screen once nothing is waiting any more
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
  const photo = slots.nutrition ?? null;
  const reviewingPhoto = !!photo && (phase.k === "idle" || phase.k === "retake" || phase.k === "failed" || phase.k === "extracting");
  const ready_ = !!fixture || (signedIn && !!token);

  // A new step (photo review → details, or manual entry) replaces the content above the button the user just pressed:
  // bring its start into view instead of leaving them at the bottom of a page that changed under them.
  const step = reviewingPhoto ? "photo" : phase.k === "rows" || phase.k === "manual" ? phase.k : "home";
  const lastStep = useRef(step);
  useEffect(() => {
    if (lastStep.current === step) return;
    lastStep.current = step;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: smooth ? "smooth" : "auto" }); // braces: scrollTo may return a Promise
  }, [step]);

  /** Drop the photo being reviewed; any product already open stays. */
  function discardPhoto() {
    abort.current?.abort();
    resetPhotos();
    setEditError(null);
    setPhase({ k: "idle" });
  }
  /** "Retake Photo" on the details screen: these values are replaced by a new capture. */
  function retake() {
    discardPhoto();
    update({ scan: null });
  }

  const s = (screen: string, k: string) => t(`stitch.${screen}.${k}`);
  const header =
    phase.k === "rows" && review ? (
      <Header title={s("reviewNutritionDetails", "headerTitle")} sub={s("reviewNutritionDetails", "headerSub")} back={{ href: "/", label: t("tabs.home") }} />
    ) : reviewingPhoto ? (
      <Header title={s("reviewNutritionLabel", "headerTitle")} sub={s("reviewNutritionLabel", "headerSub")} back={{ href: fixture ? `/scan?fixture=${fixture}` : "/scan", label: t("tabs.scan"), onClick: discardPhoto }} />
    ) : (
      <Header
        title={s("scanFood", "headerTitle")}
        sub={s("scanFood", "headerSub")}
        back={{ href: "/", label: t("tabs.home") }}
        actions={<ScanHelpButton open={help} onToggle={() => setHelp((h) => !h)} />}
        note={linkedBarcode ? t("scan.forBarcode", { code: linkedBarcode }) : undefined}
      />
    );

  const slotError = slotErrors.nutrition;
  const notice = (
    <>
      {slotError && <Banner tone="error" icon="error" title={t(`scan.reject.${slotError}`)} />}
      {phase.k === "failed" && !photo && <Banner tone="error" icon="error" title={phase.message} />}
      {busySlot && !photo && (
        <p role="status" className="font-body text-body-sm text-on-surface-variant text-center">
          {t("scan.checkingPhoto")}
        </p>
      )}
      {fixture && <p className="font-body text-body-sm text-on-surface-variant text-center">{t("scan.sampleNote")}</p>}
    </>
  );

  return (
    <>
      {header}
      <Page pad={phase.k === "rows" || reviewingPhoto ? 184 : 144}>
        {actionError && <Banner tone="error" icon="error" title={actionError} />}
        {/* Two inputs: the camera one forces the camera; the gallery one must NOT (a phone would reopen the camera). */}
        <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="sr-only" aria-label={t("scan.takePhoto")} tabIndex={-1} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void onPick(f, targetSlot.current); }} />
        <input ref={galleryInput} type="file" accept="image/*" className="sr-only" aria-label={t("scan.chooseGallery")} tabIndex={-1} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void onPick(f, targetSlot.current); }} />

        {!reviewingPhoto && (phase.k === "idle" || phase.k === "retake" || phase.k === "failed") && (
          <ScanFoodHome
            view={liveUnavailable || turnstileError ? "unavailable" : busySlot ? "capturing" : "ready"}
            notice={notice}
            onCapture={() => openPicker("nutrition", "camera")}
            onGallery={() => openPicker("nutrition", "gallery")}
            onManual={() => setPhase({ k: "manual" })}
            help={help}
            onCloseHelp={() => setHelp(false)}
          />
        )}

        {reviewingPhoto && photo && (
          <ReviewLabel
            photo={photo}
            phase={phase.k === "retake" || phase.k === "failed" || phase.k === "extracting" ? phase : { k: "label" }}
            busy={busySlot !== null}
            editError={editError ?? (slotError ? t(`scan.reject.${slotError}`) : null)}
            extractLabel={ready_ ? s("reviewNutritionLabel", "extractBtn") : t("scan.gettingReady")}
            canExtract={ready_}
            onRotate={() => void editPhoto(nextRotation(0), null)}
            onCrop={(r) => void editPhoto(0, r)}
            onRecheck={() => void editPhoto(0, null)}
            onRetake={discardPhoto}
            onExtract={() => void submitPhotos()}
            onCancel={() => abort.current?.abort()}
          />
        )}

        {phase.k === "manual" && <ManualEntry onSubmit={saveManual} onCancel={() => setPhase({ k: "idle" })} />}

        {phase.k === "rows" && review && (
          <ReviewDetails
            scan={review}
            reference={verifyRef}
            columnConflict={columnConflict}
            isLocal={isLocal}
            canContinue={canContinue}
            onCorrect={correct}
            onConfirm={confirm}
            onColumn={(keep) => void chooseColumn(keep)}
            onProduct={(name, brand) => update((d) => (d.scan ? { scan: { ...d.scan, product: { ...d.scan.product, name, brand } } } : {}))}
            onRetake={retake}
          >
            {verifyRef && (
              <LabelVerification
                reference={verifyRef}
                label={review}
                onConfirm={(rows) => confirm(rows)}
                onRetake={retake}
                onDone={(product) => {
                  update({ scan: product, verifyRef: null, portions: {} });
                  router.push("/product");
                }}
              />
            )}
          </ReviewDetails>
        )}
        {phase.k === "idle" && !reviewingPhoto && help && (
          <button type="button" className={SK.textLink} onClick={() => setPhase({ k: "manual" })}>
            {t("scan.enterManually")}
          </button>
        )}
        {/* The human check stays mounted across the capture and review phases (its token is single-use). */}
        {!fixture && liveConfigured() && (
          <div className={signedIn && phase.k === "rows" ? "hidden" : "relative flex max-w-full justify-center overflow-hidden"}>
            <Turnstile quiet ref={turnstile} onToken={onToken} onError={() => setTurnstileError(true)} />
          </div>
        )}
      </Page>
    </>
  );
}

/** After a user edit, re-run validation; user-confirmed or corrected rows keep their state. */
function validateAfterUserChange(rows: NutrientRecord[]): NutrientRecord[] {
  return validateRecords(rows).records;
}
