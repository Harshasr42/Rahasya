"use client";
// Barcode discovery. Camera reading uses the native BarcodeDetector or, where it is missing (iOS Safari, desktop
// Chrome on Windows), the self-hosted zxing-wasm reader. Typing the barcode, searching and photographing the label are
// always on screen, and the typed/scanned code is kept in app state so switching never loses progress.
// The server asks every product source (src/products/productDiscovery.ts); "not found" opens a recovery flow, never
// a dead end, and every failure is a plain sentence with a next step.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { destinationAfterFind, useApp } from "@/components/AppState";
import { Button, ErrorState, Header, NavRow, Page, Skeleton } from "@/components/ui";
import { IconBarcode, IconCamera, IconPencil, IconSearch } from "@/components/icons";
import { t } from "@/lib/i18n";
import { lookupBarcodeClient } from "@/lib/products";
import { cameraAvailable, createFrameReader } from "@/lib/barcodeReader";
import { catalogueToCurrent, type BarcodeView, type Current } from "@/lib/productView";
import { checkBarcode, cleanCode } from "@/products/barcode";
import { SAMPLE_BARCODE, sampleBarcodeView } from "@/fixtures";
import type { CatalogueProduct } from "@/types/catalogue";

type Phase =
  | { k: "idle" }
  | { k: "looking"; code: string }
  | { k: "variants"; products: CatalogueProduct[] }
  | { k: "not_found"; code: string; storeInternal: boolean }
  | { k: "error"; message: string; retry: boolean; code: string };

type Cam = { k: "off" } | { k: "starting" } | { k: "on"; reader: "native" | "zxing" } | { k: "unsupported" } | { k: "insecure" } | { k: "denied" };

/** Message key for a typed code that cannot be looked up (S3: store codes are accepted, never errors). */
export function typedCodeError(raw: string): string | null {
  const c = checkBarcode(raw);
  if (c.kind === "gtin" || c.kind === "store_internal") return null;
  if (c.kind === "bad_check_digit") return "barcode.badCheckDigit";
  return c.reason === "empty" ? "barcode.empty" : "barcode.invalid";
}

export function BarcodeScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const { data, update, reset, ready } = useApp();
  const sample = params.get("fixture") === "barcode";
  const [phase, setPhase] = useState<Phase>({ k: "idle" });
  const [cam, setCam] = useState<Cam>({ k: "off" });
  const [inputError, setInputError] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<number | null>(null);
  const abort = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  /** One lookup at a time: a second detection of the same packet while a lookup runs is ignored. */
  const inFlight = useRef<string | null>(null);
  const draft = data.barcodeDraft;

  const stopCamera = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach((tr) => tr.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      abort.current?.abort();
      stopCamera(); // the camera is always released when leaving the screen
    };
  }, [stopCamera]);

  const show = useCallback(
    (v: BarcodeView, code: string) => {
      if (!mounted.current) return;
      if (v.k === "product") {
        reset(sample ? { kind: "fixture", name: "barcode" } : { kind: "live" });
        update({ scan: v.current, portions: {}, barcodeDraft: code });
        router.push(destinationAfterFind(v.current, update));
      } else if (v.k === "variants") setPhase({ k: "variants", products: v.products });
      else if (v.k === "not_found") setPhase({ k: "not_found", code, storeInternal: !!v.storeInternal });
      else setPhase({ k: "error", message: v.message, retry: v.retry, code });
    },
    [reset, update, router, sample],
  );

  const lookup = useCallback(
    async (raw: string) => {
      const code = cleanCode(raw);
      if (inFlight.current === code) return; // duplicate scan while the same lookup is running
      update({ barcodeDraft: code });
      const err = typedCodeError(code);
      if (err) {
        setInputError(t(err));
        return;
      }
      setInputError(null);
      stopCamera();
      setCam({ k: "off" });
      setPhase({ k: "looking", code });
      if (sample) return show(sampleBarcodeView(code), code);
      abort.current?.abort();
      const ctrl = new AbortController();
      abort.current = ctrl;
      inFlight.current = code;
      try {
        show(await lookupBarcodeClient(code, ctrl.signal), code);
      } catch {
        if (mounted.current) setPhase({ k: "idle" }); // cancelled by the user or by leaving
      } finally {
        if (inFlight.current === code) inFlight.current = null;
      }
    },
    [update, stopCamera, show, sample],
  );

  async function startCamera() {
    if (typeof window !== "undefined" && !window.isSecureContext) return setCam({ k: "insecure" });
    if (!cameraAvailable()) return setCam({ k: "unsupported" });
    setCam({ k: "starting" });
    const reader = await createFrameReader();
    if (!mounted.current) return;
    if (!reader) return setCam({ k: "unsupported" });
    let s: MediaStream;
    try {
      s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false });
    } catch (e) {
      if (!mounted.current) return;
      return setCam({ k: (e as DOMException)?.name === "NotAllowedError" ? "denied" : "unsupported" });
    }
    // The user may have left while permission was being asked: release the camera at once.
    if (!mounted.current) {
      s.getTracks().forEach((tr) => tr.stop());
      return;
    }
    stream.current = s;
    if (video.current) {
      video.current.srcObject = s;
      await video.current.play().catch(() => undefined);
    }
    setCam({ k: "on", reader: reader.kind });
    const tick = async () => {
      if (!stream.current || !video.current) return;
      if (video.current.readyState >= 2 && !inFlight.current) {
        const codes = (await reader.read(video.current)).map(cleanCode);
        const code = codes.find((c) => checkBarcode(c).kind === "gtin");
        if (code) return void lookup(code);
      }
      if (stream.current) timer.current = window.setTimeout(tick, reader.kind === "native" ? 250 : 400);
    };
    void tick();
  }

  function pickVariant(p: CatalogueProduct) {
    const c: Current = catalogueToCurrent(p);
    reset({ kind: "live" });
    update({ scan: c, portions: {} });
    router.push(destinationAfterFind(c, update));
  }

  if (!ready) return null;
  const looking = phase.k === "looking";
  const camOn = cam.k === "on";
  const camMessage = cam.k === "unsupported" ? "barcode.noDetector" : cam.k === "denied" ? "barcode.cameraDenied" : cam.k === "insecure" ? "barcode.insecure" : null;

  return (
    <>
      <Header sample={sample} back={{ href: "/", label: t("tabs.scan") }} />
      <Page>
        <h1 className="text-[2rem] font-semibold leading-tight">{t("barcode.title")}</h1>
        <p className="mt-1 text-ink-2">{t("barcode.lead")}</p>

        {/* Camera */}
        <div className="relative mt-4 grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-2xl bg-black text-white">
          <video ref={video} playsInline muted className={`absolute inset-0 size-full object-cover ${camOn ? "" : "hidden"}`} aria-label={t("barcode.cameraLabel")} />
          {camOn && (
            <>
              <span aria-hidden="true" className="corner absolute inset-[18%_12%] rounded-xl border-2 border-white/80" />
              <span aria-hidden="true" className="absolute inset-x-[14%] top-1/2 h-0.5 -translate-y-1/2 rounded bg-accent" />
              <p role="status" className="absolute inset-x-0 top-3 text-center text-[14px] font-bold text-white drop-shadow">
                {t("barcode.pointAt")}
              </p>
            </>
          )}
          {!camOn && (
            <div className="relative z-10 flex flex-col items-center gap-3 px-6 text-center">
              <span className="grid size-16 place-items-center rounded-2xl bg-white/10">
                <IconBarcode size={32} />
              </span>
              {sample ? (
                <p className="text-[15px] text-white/90">{t("barcode.sampleHint", { code: SAMPLE_BARCODE })}</p>
              ) : camMessage ? (
                <p className="max-w-[36ch] text-[15px] text-white/90">{t(camMessage)}</p>
              ) : (
                <Button onClick={startCamera} disabled={cam.k === "starting" || looking}>
                  <IconCamera size={20} /> {t(cam.k === "starting" ? "barcode.starting" : "barcode.startCamera")}
                </Button>
              )}
            </div>
          )}
          {camOn && (
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setCam({ k: "off" });
              }}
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
              className={`min-h-12 min-w-0 flex-1 rounded-xl border bg-surface px-3 text-lg font-bold tracking-wider ${inputError ? "border-danger" : "border-line-strong"}`}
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
              <p className="text-[14px] text-ink-3">{t("barcode.lookingStages")}</p>
              <Skeleton className="mt-3 h-5 w-2/3" />
              <Skeleton className="mt-2 h-4 w-1/2" />
            </div>
          )}

          {phase.k === "not_found" && <Recovery code={phase.code} storeInternal={phase.storeInternal} onRetype={() => input.current?.focus()} />}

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
                        {p.brand} {p.name} · {p.variant}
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
        {phase.k !== "not_found" && (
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
    </>
  );
}

/** "We couldn't find an exact match yet" — every way to identify the product, none of them forced. */
function Recovery({ code, storeInternal, onRetype }: { code: string; storeInternal: boolean; onRetype: () => void }) {
  return (
    <section aria-labelledby="rec-h" className="rise overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-soft)]">
      <div className="p-4 pb-2">
        <h2 id="rec-h" className="text-lg font-semibold leading-snug">
          {t("recovery.title")}
        </h2>
        <p className="mt-1 break-words text-[15px] text-ink-2">{t(storeInternal ? "recovery.storeCode" : "recovery.body", { code })}</p>
      </div>
      <div className="divide-y divide-line">
        <NavRow href={`/scan?barcode=${encodeURIComponent(code)}`} icon={<IconCamera size={22} />} title={t("recovery.photoLabel")} note={t("recovery.photoLabelNote")} />
        <NavRow href="/search" icon={<IconSearch size={22} />} title={t("recovery.search")} note={t("recovery.searchNote")} />
        <NavRow onClick={onRetype} icon={<IconBarcode size={22} />} title={t("recovery.retype")} note={t("recovery.retypeNote")} />
        <NavRow href={`/scan?barcode=${encodeURIComponent(code)}&manual=1`} icon={<IconPencil size={22} />} title={t("recovery.manual")} note={t("recovery.manualNote")} />
      </div>
    </section>
  );
}
