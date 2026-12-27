"use client";
// Barcode discovery. Camera reading uses the native BarcodeDetector or, where it is missing (iOS Safari, desktop
// Chrome on Windows), the self-hosted zxing-wasm reader. Typing the barcode, searching and photographing the label are
// always on screen, and the typed/scanned code is kept in app state so switching never loses progress.
// The resolver (/api/products/resolve) answers with one next step: open the product, "is this yours?", check the digits, or
// photograph the label (LabelCapture). There is no "not found", and every failure is a plain sentence with a next step.
import { fixtureParam } from "@/fixtures/gate";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { destinationAfterFind, useApp, type CaptureState } from "@/components/AppState";
import { LabelCapture } from "@/components/LabelCapture";
import { Button, ErrorState, Header, Page, Skeleton, ScreenLoader } from "@/components/ui";
import { IconBarcode, IconCamera, IconSearch } from "@/components/icons";
import { t } from "@/lib/i18n";
import { resolveBarcode, type Lookup } from "@/lib/nutrition-resolver/client";
import { CameraStatus } from "@/components/CameraStatus";
import { isProblem, useBarcodeCamera, type Detection } from "@/lib/useBarcodeCamera";
import { catalogueToCurrent, displayName, entryToCurrent, type BarcodeView, type Current } from "@/lib/productView";
import { IdentityCandidates } from "@/components/IdentityCandidates";
import { buildHandoff, buildManualHandoff } from "@/products/handoff";
import { buildRecovery } from "@/products/recovery";
import { ManualIdentityForm } from "@/components/ManualIdentityForm";
import { setUserName } from "@/products/userNames";
import type { EntryView, IdentityBlock } from "@/products/response";
import type { IdentityHandoff, ManualIdentity } from "@/contracts/candidate";
import { checkBarcode, cleanCode } from "@/products/barcode";
import { buildBarcodeEntry, type BarcodeEntry } from "@/contracts";
import { SAMPLE_BARCODE, sampleBarcodeView } from "@/fixtures";
import type { CatalogueProduct } from "@/types/catalogue";
import type { Portion } from "@/types/nutrition";

type Phase =
  | { k: "idle" }
  | { k: "looking"; code: string; web?: boolean }
  | { k: "variants"; products: CatalogueProduct[] }
  /** Candidates that need the user's confirmation (likely / ambiguous / different variant, pack or market / no details). */
  | { k: "confirm"; code: string; identity: IdentityBlock; entries: EntryView[] }
  /** Nobody has its nutrition yet: photograph the label. What is known is in app state (data.capture). */
  | { k: "capture" }
  | { k: "error"; message: string; retry: boolean; code: string };

/** A named food starts at its medium size. */
const startPortion = (c: Current): Record<string, Portion> => (c.finding?.portions ? { quick: { kind: "quantity", value: String(c.finding.portions[1]), unit: "g" } } : {});

/** Message key for a typed code that cannot be looked up (S3: store codes are accepted, never errors). */
export function typedCodeError(raw: string): string | null {
  const c = checkBarcode(raw);
  if (c.kind === "gtin" || c.kind === "store_internal") return null;
  if (c.kind === "bad_check_digit") return "barcode.badCheckDigit";
  return c.reason === "empty" ? "barcode.empty" : "barcode.invalid";
}

const BLANK: CaptureState = { code: "", kind: "unknown", message: null, retry: false, web: "off", known: null, rejected: null, front: null };

export function BarcodeScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const { data, update, reset, ready } = useApp();
  const sample = fixtureParam(params) === "barcode";
  const [phaseState, setPhase] = useState<Phase>({ k: "idle" });
  /** The "name the product yourself" sheet (open for this barcode, or none). */
  const [manual, setManual] = useState<{ code: string | null } | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  /** One lookup at a time: a second detection of the same packet while a lookup runs is ignored. */
  const inFlight = useRef<string | null>(null);
  /** How the code being looked up was entered (camera with its detector, or typed): handed on with the product. */
  const entryRef = useRef<BarcodeEntry | null>(null);
  const draft = data.barcodeDraft;

  // The camera session (stream, reader, watchdogs, release on leaving) lives in the shared hook.
  const scanned = useRef<(code: string, d: Detection) => void>(() => undefined);
  const { state: camState, facing, hint, videoRef, start: startCamera, stop: stopCamera, chooseAvailableCamera } = useBarcodeCamera({ onCode: (code, d) => scanned.current(code, d) });
  // "This isn't my product" from Quick View: back here with the scanned code kept, straight to the recovery options.
  const wrong = params.get("wrong") === "1";
  // The label step survives signing in, a reload and coming back: it is in the address and in app state.
  const kept = params.get("capture") === "1" && data.capture !== null;
  const capture: CaptureState | null = phaseState.k === "capture" || (phaseState.k === "idle" && kept) ? data.capture : phaseState.k === "idle" && wrong && draft ? { ...BLANK, code: draft, kind: "rejected" } : null;
  const phase: Phase = capture ? { k: "capture" } : phaseState.k === "capture" ? { k: "idle" } : phaseState;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      abort.current?.abort();
    };
  }, []);

  /** Open Quick View for a product whose identity is settled; the identity handoff travels with it. */
  const openProduct = useCallback(
    (c: Current, code: string, identity: IdentityHandoff | null) => {
      reset(sample ? { kind: "fixture", name: "barcode" } : { kind: "live" });
      update({ scan: c, portions: startPortion(c), barcodeDraft: code, entry: entryRef.current, identity, capture: null });
      router.push(destinationAfterFind(c, update));
    },
    [reset, update, router, sample],
  );

  const openCapture = useCallback(
    (c: CaptureState) => {
      update({ capture: c });
      window.history.replaceState(null, "", sample ? "/barcode?fixture=barcode&capture=1" : "/barcode?capture=1");
      setPhase({ k: "capture" });
    },
    [update, sample],
  );

  /** One answer of the resolver → one next step. */
  const showLookup = useCallback(
    (r: Lookup, code: string) => {
      if (!mounted.current) return;
      if (r.k === "product") return openProduct(r.current, code, r.settled && buildHandoff({ ...r.settled, confirmedBy: "auto" }));
      if (r.k === "confirm") return setPhase({ k: "confirm", code, identity: r.identity, entries: r.entries });
      if (r.k === "check_barcode") {
        setPhase({ k: "idle" });
        setInputError(t("barcode.badCheckDigit"));
        return input.current?.focus();
      }
      update((d) => ({ recovery: buildRecovery({ reason: r.k === "capture" && !r.message ? "no_match" : "unavailable", barcode: code, query: d.searchDraft, ...(r.k === "capture" && r.providers ? { providers: r.providers } : {}), entry: d.entry }) }));
      if (r.k === "error") return setPhase({ k: "error", message: r.message, retry: r.retry, code });
      const handoff = r.known && buildHandoff({ ...r.known, confirmedBy: "auto" });
      openCapture({
        ...BLANK, code, retry: r.retry, web: r.web,
        kind: handoff ? "known" : r.message ? "down" : r.storeInternal ? "store" : r.first ? "first" : "unknown",
        message: r.message ?? (r.web === "searched" ? "capture.webNothing" : r.web === "limit" ? "capture.webLimit" : null),
        known: r.known && handoff ? { entry: r.known.entry, handoff } : null,
      });
    },
    [openProduct, openCapture, update],
  );

  /** Sample mode only: the recorded answers. */
  const show = useCallback(
    (v: BarcodeView, code: string) => {
      if (!mounted.current) return;
      if (v.k === "product") {
        reset(sample ? { kind: "fixture", name: "barcode" } : { kind: "live" });
        update({ scan: v.current, portions: {}, barcodeDraft: code, entry: entryRef.current });
        router.push(destinationAfterFind(v.current, update));
      } else if (v.k === "identified") {
        const lead = v.entries[v.identity.groups[0].lead];
        if (v.identity.verdict === "exact") {
          const handoff = buildHandoff({ identity: v.identity, entry: lead, confirmedBy: "auto" });
          const p = entryToCurrent(lead);
          if (p && handoff) openProduct(p.current, code, handoff);
          else if (handoff) openCapture({ ...BLANK, code, kind: "known", known: { entry: lead, handoff } });
          else setPhase({ k: "error", message: "lookup.unrecognised", retry: false, code });
        } else setPhase({ k: "confirm", code, identity: v.identity, entries: v.entries });
      } else if (v.k === "variants") setPhase({ k: "variants", products: v.products });
      else if (v.k === "not_found") {
        update((d) => ({ recovery: buildRecovery({ reason: "no_match", barcode: code, query: d.searchDraft, providers: v.providers, entry: d.entry }) }));
        openCapture({ ...BLANK, code, kind: v.storeInternal ? "store" : "unknown" });
      } else {
        update((d) => ({ recovery: buildRecovery({ reason: "unavailable", barcode: code, query: d.searchDraft, entry: d.entry }) }));
        setPhase({ k: "error", message: v.message, retry: v.retry, code });
      }
    },
    [reset, update, router, sample, openProduct, openCapture],
  );

  const lookup = useCallback(
    async (raw: string, detection?: Detection, web = false) => {
      const code = cleanCode(raw);
      if (inFlight.current === code) return; // duplicate scan while the same lookup is running
      update({ barcodeDraft: code });
      const err = typedCodeError(code);
      if (err) {
        setInputError(t(err));
        return;
      }
      setInputError(null);
      const prev = entryRef.current;
      entryRef.current = prev && prev.code === code ? prev : buildBarcodeEntry(code, detection ? "camera" : "typed", detection);
      stopCamera();
      update({ recovery: null, capture: null }); // a new lookup starts a new recovery context
      if (/capture=1|wrong=1/.test(window.location.search)) window.history.replaceState(null, "", sample ? "/barcode?fixture=barcode" : "/barcode");
      setPhase({ k: "looking", code, web });
      if (sample) return show(sampleBarcodeView(code), code);
      abort.current?.abort();
      const ctrl = new AbortController();
      abort.current = ctrl;
      inFlight.current = code;
      try {
        showLookup(await resolveBarcode(code, { signal: ctrl.signal, web }), code);
      } catch {
        if (mounted.current) setPhase({ k: "idle" }); // cancelled by the user or by leaving
      } finally {
        if (inFlight.current === code) inFlight.current = null;
      }
    },
    [update, stopCamera, show, showLookup, sample],
  );
  useEffect(() => {
    scanned.current = (code, d) => void lookup(code, d);
  }, [lookup]);
  // Arriving from search with a barcode (?code=): look it up once, through the same pipeline as a scan.
  const autoCode = params.get("code");
  const autoRan = useRef(false);
  useEffect(() => {
    if (!ready || !autoCode || autoRan.current || sample) return;
    const h = window.setTimeout(() => {
      autoRan.current = true; // marked only when it really starts, so a re-render before then cannot cancel it for good
      void lookup(autoCode);
    }, 0);
    return () => window.clearTimeout(h);
  }, [ready, autoCode, sample, lookup]);

  function pickVariant(p: CatalogueProduct) {
    const c: Current = catalogueToCurrent(p);
    reset({ kind: "live" });
    update({ scan: c, portions: {}, entry: entryRef.current });
    router.push(destinationAfterFind(c, update));
  }

  /** The user chose a candidate: identity is settled by THEM (never as a verification of its values). */
  function confirmCandidate(code: string, identity: IdentityBlock, entry: EntryView) {
    const handoff = buildHandoff({ identity, entry, confirmedBy: "user" });
    if (!handoff) return setPhase({ k: "error", message: "lookup.unrecognised", retry: false, code });
    const p = entryToCurrent(entry, { confirmedByUser: true });
    if (p) openProduct(p.current, code, handoff);
    else openCapture({ ...BLANK, code, kind: "known", known: { entry, handoff } });
  }
  /** "This isn't my product": nothing is lost — the code, the turned-down candidates and each provider's outcome are kept. */
  function reject(code: string, identity: IdentityBlock | null, entries: EntryView[]) {
    update((d) => ({
      recovery: buildRecovery({ reason: "rejected", barcode: code, query: d.searchDraft, candidates: entries.map((e) => e.candidate), providers: identity?.providers, entry: d.entry }),
    }));
    openCapture({ ...BLANK, code, kind: "rejected", rejected: identity ? { identity, entries } : null });
  }
  /** The user described the product themselves: it stays THEIR note (confirmedBy "manual"), never a catalogue record. */
  function submitManual(code: string | null, m: ManualIdentity) {
    const h = buildManualHandoff({ scannedBarcode: code, manual: m, providers: data.recovery?.providers });
    if (!h) return;
    if (code) setUserName(code, [m.brand, m.name].filter(Boolean).join(" ")); // shown as "added by you" wherever the name is used
    const recovery = data.recovery;
    reset({ kind: "live" });
    update({ barcodeDraft: code ?? "", entry: entryRef.current, identity: h, recovery });
    setManual(null);
    router.push(code ? `/scan?barcode=${encodeURIComponent(code)}` : "/scan");
  }
  /** The label was read but something is doubtful: today's review, with the identity that was settled here. */
  function reviewLabel(code: string, current: Current) {
    const identity = capture?.known?.handoff ?? null;
    reset({ kind: "live" });
    update({ scan: current, portions: {}, barcodeDraft: code, entry: entryRef.current, identity, capture: null });
    router.push(`/scan?barcode=${encodeURIComponent(code)}&review=1`);
  }

  if (!ready) return <ScreenLoader />;
  const looking = phase.k === "looking";
  const camOn = camState === "on";

  return (
    <>
      <Header sample={sample} back={data.pickingSlot ? { href: "/compare", label: t("compareHub.title") } : { href: "/scan", label: t("tabs.scan") }} note={data.pickingSlot ? t("p5.cmp.picking", { slot: data.pickingSlot.toUpperCase() }) : undefined} />
      <Page>
        <h1 className="text-[2rem] font-semibold leading-tight">{t("barcode.title")}</h1>
        <p className="mt-1 text-ink-2">{t("barcode.lead")}</p>

        {/* Camera */}
        <div className="relative mt-4 grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-2xl bg-black text-white">
          <video ref={videoRef} playsInline muted className={`absolute inset-0 size-full object-cover ${camOn ? "" : "hidden"}`} aria-label={t("barcode.cameraLabel")} />
          {camOn && (
            <>
              <span aria-hidden="true" className="reticle-pulse absolute left-[12%] top-[18%] size-7 rounded-tl-xl border-l-[3px] border-t-[3px] border-white" />
              <span aria-hidden="true" className="reticle-pulse absolute right-[12%] top-[18%] size-7 rounded-tr-xl border-r-[3px] border-t-[3px] border-white" />
              <span aria-hidden="true" className="reticle-pulse absolute bottom-[18%] left-[12%] size-7 rounded-bl-xl border-b-[3px] border-l-[3px] border-white" />
              <span aria-hidden="true" className="reticle-pulse absolute bottom-[18%] right-[12%] size-7 rounded-br-xl border-b-[3px] border-r-[3px] border-white" />
              <span aria-hidden="true" className="reticle-pulse absolute inset-x-[14%] top-1/2 h-0.5 -translate-y-1/2 rounded bg-primary/80" />
              {facing !== "environment" && (
                <p className="absolute inset-x-0 top-14 text-center text-[13px] font-bold text-white drop-shadow">{t(facing === "user" ? "barcode.facingUser" : "barcode.facingUnknown")}</p>
              )}
              {hint && (
                <p role="status" className="absolute inset-x-3 bottom-16 rounded-lg bg-black/60 px-3 py-2 text-center text-[14px] font-bold text-white">
                  {t("barcode.noCodeHint")}
                </p>
              )}
            </>
          )}
          {(camOn || looking) && (
            <p role="status" className="absolute left-1/2 top-3 z-20 max-w-[calc(100%-1.5rem)] -translate-x-1/2 truncate rounded-full border border-white/15 bg-black/45 px-4 py-1.5 text-center text-[14px] font-bold text-white backdrop-blur-xl">
              {t(looking ? "barcode.foundChecking" : "barcode.pointAt")}
            </p>
          )}
          {!camOn && (
            <div className="relative z-10 flex flex-col items-center gap-3 px-6 text-center">
              <span className="grid size-16 place-items-center rounded-2xl bg-white/10">
                <IconBarcode size={32} />
              </span>
              {sample ? (
                <p className="text-[15px] text-white/90">{t("barcode.sampleHint", { code: SAMPLE_BARCODE })}</p>
              ) : isProblem(camState) ? (
                <CameraStatus state={camState} onRetry={() => void startCamera(true)} onUseAvailable={() => void chooseAvailableCamera()} />
              ) : (
                <Button onClick={() => void startCamera(true)} disabled={camState === "starting" || looking}>
                  <IconCamera size={20} /> {t(camState === "starting" ? "barcode.starting" : "barcode.startCamera")}
                </Button>
              )}
            </div>
          )}
          {camOn && (
            <button
              type="button"
              onClick={() => stopCamera()}
              className="pressable absolute bottom-3 right-3 z-10 min-h-11 rounded-full bg-black/60 px-4 font-bold text-white"
            >
              {t("barcode.stopCamera")}
            </button>
          )}
        </div>

        {/* Typed barcode: always available */}
        <form
          className="mt-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void lookup(draft);
          }}
        >
          <label htmlFor="bc" className="text-[14px] font-bold text-ink-2">
            {t("barcode.typeLabel")}
          </label>
          <div className="mt-1 flex gap-2">
            <input
              ref={input}
              id="bc"
              inputMode="numeric"
              autoComplete="off"
              maxLength={18}
              value={draft}
              onChange={(e) => {
                update({ barcodeDraft: e.target.value.replace(/[^\d\s-]/g, "") });
                if (inputError) setInputError(null);
              }}
              aria-invalid={!!inputError}
              aria-describedby={inputError ? "bc-err" : "bc-hint"}
              className={`min-h-12 min-w-0 flex-1 rounded-2xl border bg-white px-3 text-lg font-bold tracking-wider focus:ring-2 focus:ring-primary/20 ${inputError ? "border-danger" : "border-black/[0.08]"}`}
              placeholder="8901234567890"
            />
            <Button type="submit" disabled={looking || cleanCode(draft).length < 4}>
              {t(looking ? "barcode.looking" : "barcode.find")}
            </Button>
          </div>
          {inputError ? (
            <p id="bc-err" role="alert" className="mt-1 font-bold text-danger">
              {inputError}
            </p>
          ) : (
            <p id="bc-hint" className="mt-1 text-[14px] text-ink-3">
              {t("barcode.typeHint")}
            </p>
          )}
        </form>

        {/* Result states */}
        <div aria-live="polite" className="mt-4">
          {looking && (
            <div className="rounded-2xl border border-line bg-surface p-4" aria-busy="true">
              <div className="flex items-center justify-between gap-3">
                <p className="min-w-0 break-words font-bold">{t("barcode.lookingFor", { code: phase.code })}</p>
                {!sample && (
                  <Button variant="ghost" onClick={() => abort.current?.abort()}>
                    {t("scan.cancel")}
                  </Button>
                )}
              </div>
              <p className="text-[14px] text-ink-3">{t(phase.web ? "capture.busy.web" : "barcode.lookingStages")}</p>
              <Skeleton className="mt-3 h-5 w-2/3" />
              <Skeleton className="mt-2 h-4 w-1/2" />
            </div>
          )}

          {phase.k === "confirm" && (
            <IdentityCandidates
              identity={phase.identity}
              entries={phase.entries}
              onConfirm={(e) => confirmCandidate(phase.code, phase.identity, e)}
              onReject={() => reject(phase.code, phase.identity, phase.entries)}
            />
          )}

          {capture && (
            <LabelCapture
              key={capture.code}
              capture={capture}
              sample={sample}
              onOpen={(c) => openProduct(c, capture.code, capture.known?.handoff ?? null)}
              onReview={(c) => reviewLabel(capture.code, c)}
              onFront={(front) => openCapture({ ...capture, message: null, front })}
              onRetry={() => void lookup(capture.code)}
              onWeb={() => void lookup(capture.code, undefined, true)}
              onRetype={() => input.current?.focus()}
              onManual={() => setManual({ code: capture.code })}
              onReject={capture.known ? () => reject(capture.code, null, [capture.known!.entry]) : undefined}
              onShowCandidates={capture.rejected ? () => setPhase({ k: "confirm", code: capture.code, ...capture.rejected! }) : undefined}
            />
          )}

          {phase.k === "error" && (
            <ErrorState title={t(phase.message)} onRetry={phase.retry ? () => void lookup(phase.code) : undefined}>
              <Link
                href={`/scan?barcode=${encodeURIComponent(phase.code)}`}
                className="pressable inline-flex min-h-12 items-center gap-2 rounded-xl px-3 font-bold text-primary hover:bg-primary-wash"
              >
                <IconCamera size={18} /> {t("recovery.photoLabel")}
              </Link>
            </ErrorState>
          )}

          {phase.k === "variants" && (
            <section>
              <h2 className="text-lg font-semibold">{t("search.pickVariant")}</h2>
              <ul className="mt-2 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
                {phase.products.map((p) => (
                  <li key={p.id}>
                    <button type="button" onClick={() => pickVariant(p)} className="pressable flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left font-bold hover:bg-muted">
                      <span className="min-w-0 break-words">
                        {displayName(p.brand, p.name)} · {p.variant}
                      </span>
                      <span className="shrink-0 text-ink-2">
                        {p.netQty} {p.netUnit}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* Other ways: always one tap away (the recovery flow lists them itself). */}
        {!capture && (
          <nav aria-label={t("barcode.otherWays")} className="mt-6 grid grid-cols-2 gap-3">
            <Link href="/scan" className="pressable flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface px-3 text-center font-bold hover:bg-muted">
              <IconCamera size={20} className="shrink-0" /> {t("home.photoShort")}
            </Link>
            <Link href="/search" className="pressable flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface px-3 text-center font-bold hover:bg-muted">
              <IconSearch size={20} className="shrink-0" /> {t("home.searchShort")}
            </Link>
          </nav>
        )}
        <p className="mt-4 text-[14px] text-ink-3">{t("barcode.sourceNote")}</p>
      </Page>
      {manual && <ManualIdentityForm code={manual.code} onSubmit={(m) => submitManual(manual.code, m)} onClose={() => setManual(null)} />}
    </>
  );
}
