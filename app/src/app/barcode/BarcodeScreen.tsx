"use client";
// Barcode discovery (master plan §6). Camera + native BarcodeDetector where the browser has it; a typed barcode,
// Search and Photograph are ALWAYS visible underneath, and the typed/scanned code is kept in app state, so switching
// to a fallback never loses progress. Lookup: RAHASYA catalogue first, then Open Food Facts (community data).
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppState";
import { Alert, Button, Header } from "@/components/ui";
import { IconBarcode, IconCamera, IconSearch } from "@/components/icons";
import { t } from "@/lib/i18n";
import { lookupBarcodeClient } from "@/lib/products";
import { catalogueToCurrent, cleanBarcode, gtinValid, type BarcodeView, type Current } from "@/lib/productView";
import { SAMPLE_BARCODE, sampleBarcodeView } from "@/fixtures";
import type { CatalogueProduct } from "@/types/catalogue";

interface DetectedBarcode {
  rawValue: string;
}
interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<DetectedBarcode[]>;
}
type DetectorCtor = new (opts: { formats: string[] }) => BarcodeDetectorLike;
const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"];

/** Camera barcode reading is supported only when the browser exposes BarcodeDetector AND getUserMedia. */
export function cameraBarcodeSupport(): "supported" | "no_detector" | "no_camera" {
  if (typeof window === "undefined") return "no_detector";
  if (!("BarcodeDetector" in window)) return "no_detector";
  if (!navigator.mediaDevices?.getUserMedia) return "no_camera";
  return "supported";
}

type Phase =
  | { k: "idle" }
  | { k: "looking"; code: string }
  | { k: "variants"; products: CatalogueProduct[] }
  | { k: "not_found"; code: string }
  | { k: "error"; message: string; retry: boolean; code: string };

type Cam = { k: "off" } | { k: "starting" } | { k: "on" } | { k: "unsupported" } | { k: "denied" };

export function BarcodeScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const { data, update, reset, ready } = useApp();
  const sample = params.get("fixture") === "barcode";
  const [phase, setPhase] = useState<Phase>({ k: "idle" });
  const [cam, setCam] = useState<Cam>({ k: "off" });
  const [inputError, setInputError] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<number | null>(null);
  const abort = useRef<AbortController | null>(null);
  const draft = data.barcodeDraft;

  const stopCamera = useCallback(() => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach((tr) => tr.stop());
    stream.current = null;
  }, []);
  useEffect(() => stopCamera, [stopCamera]);

  const show = useCallback(
    (v: BarcodeView, code: string) => {
      if (v.k === "product") {
        reset(sample ? { kind: "fixture", name: "barcode" } : { kind: "live" });
        update({ scan: v.current, portions: {}, barcodeDraft: code });
        router.push("/product");
      } else if (v.k === "variants") setPhase({ k: "variants", products: v.products });
      else if (v.k === "not_found") setPhase({ k: "not_found", code });
      else setPhase({ k: "error", message: v.message, retry: v.retry, code });
    },
    [reset, update, router, sample],
  );

  const lookup = useCallback(
    async (raw: string) => {
      const code = cleanBarcode(raw);
      update({ barcodeDraft: code });
      if (!gtinValid(code)) {
        setInputError(t("barcode.invalid"));
        return;
      }
      setInputError(null);
      stopCamera();
      setCam({ k: "off" });
      setPhase({ k: "looking", code });
      if (sample) return show(sampleBarcodeView(code), code);
      abort.current?.abort();
      abort.current = new AbortController();
      try {
        show(await lookupBarcodeClient(code, abort.current.signal), code);
      } catch {
        setPhase({ k: "idle" }); // cancelled by the user
      }
    },
    [update, stopCamera, show, sample],
  );

  async function startCamera() {
    const support = cameraBarcodeSupport();
    if (support !== "supported") {
      setCam({ k: "unsupported" });
      return;
    }
    setCam({ k: "starting" });
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      stream.current = s;
      if (video.current) {
        video.current.srcObject = s;
        await video.current.play().catch(() => undefined);
      }
      setCam({ k: "on" });
      const Detector = (window as unknown as { BarcodeDetector: DetectorCtor }).BarcodeDetector;
      const detector = new Detector({ formats: FORMATS });
      let busy = false;
      timer.current = window.setInterval(async () => {
        if (busy || !video.current || video.current.readyState < 2) return;
        busy = true;
        try {
          const found = await detector.detect(video.current);
          const code = found.map((f) => cleanBarcode(f.rawValue)).find(gtinValid);
          if (code) lookup(code);
        } catch {
          /* a frame that could not be read: keep trying */
        } finally {
          busy = false;
        }
      }, 300);
    } catch {
      stopCamera();
      setCam({ k: "denied" });
    }
  }

  function pickVariant(p: CatalogueProduct) {
    const c: Current = catalogueToCurrent(p);
    reset({ kind: "live" });
    update({ scan: c, portions: {} });
    router.push("/product");
  }

  if (!ready) return null;
  const looking = phase.k === "looking";

  return (
    <>
      <Header sample={sample} step={1} />
      <main className="page-in mx-auto w-full max-w-xl px-4 pb-16 pt-5">
        <h1 className="text-3xl font-extrabold sm:text-4xl">{t("barcode.title")}</h1>

        {/* Camera */}
        <div className="relative mt-4 grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-[28px] border-2 border-ink bg-ink text-paper">
          <video ref={video} playsInline muted className={`absolute inset-0 size-full object-cover ${cam.k === "on" ? "" : "hidden"}`} aria-label={t("barcode.cameraLabel")} />
          {cam.k === "on" && <span aria-hidden="true" className="absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-turmeric shadow-[0_0_12px_rgb(227_160_8/0.9)]" />}
          {cam.k !== "on" && (
            <div className="relative z-10 flex flex-col items-center gap-3 px-6 text-center">
              <span className="grid size-16 place-items-center rounded-full bg-turmeric text-ink">
                <IconBarcode size={30} />
              </span>
              {sample ? (
                <p className="text-[15px] text-paper/85">{t("barcode.sampleHint", { code: SAMPLE_BARCODE })}</p>
              ) : cam.k === "unsupported" ? (
                <p className="text-[15px] text-paper/85">{t("barcode.noDetector")}</p>
              ) : cam.k === "denied" ? (
                <p className="text-[15px] text-paper/85">{t("barcode.cameraDenied")}</p>
              ) : (
                <Button onClick={startCamera} disabled={cam.k === "starting" || looking}>
                  <IconCamera size={20} /> {t(cam.k === "starting" ? "barcode.starting" : "barcode.startCamera")}
                </Button>
              )}
            </div>
          )}
          {cam.k === "on" && (
            <button
              type="button"
              onClick={() => (stopCamera(), setCam({ k: "off" }))}
              className="pressable absolute bottom-3 right-3 z-10 min-h-11 rounded-full border-2 border-paper bg-ink/80 px-4 font-bold"
            >
              {t("barcode.stopCamera")}
            </button>
          )}
        </div>

        {/* Typed barcode: always available */}
        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            lookup(draft);
          }}
        >
          <label htmlFor="bc" className="text-[13px] font-bold uppercase tracking-[0.06em] text-ink-3">
            {t("barcode.typeLabel")}
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id="bc"
              inputMode="numeric"
              autoComplete="off"
              maxLength={18}
              value={draft}
              onChange={(e) => update({ barcodeDraft: e.target.value.replace(/[^\d\s-]/g, "") })}
              aria-invalid={!!inputError}
              aria-describedby={inputError ? "bc-err" : undefined}
              className="min-h-12 min-w-0 flex-1 rounded-xl border-2 border-ink bg-card px-3 text-lg font-bold tracking-wider"
              placeholder="8901234567890"
            />
            <Button type="submit" disabled={looking || cleanBarcode(draft).length < 8}>
              {t(looking ? "barcode.looking" : "barcode.find")}
            </Button>
          </div>
          {inputError && (
            <p id="bc-err" role="alert" className="mt-1 font-bold text-chilli">
              {inputError}
            </p>
          )}
        </form>

        {/* Result states */}
        <div aria-live="polite">
          {looking && (
            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="font-bold">{t("barcode.lookingFor", { code: phase.code })}</p>
              {!sample && (
                <Button variant="ghost" onClick={() => abort.current?.abort()}>
                  {t("scan.cancel")}
                </Button>
              )}
            </div>
          )}
          {phase.k === "not_found" && (
            <div className="mt-4">
              <Alert>{t("lookup.notFound")}</Alert>
            </div>
          )}
          {phase.k === "error" && (
            <div className="mt-4">
              <Alert>
                <p>{t(phase.message)}</p>
                {phase.retry && (
                  <Button variant="secondary" className="mt-2" onClick={() => lookup(phase.code)}>
                    {t("scan.retry")}
                  </Button>
                )}
              </Alert>
            </div>
          )}
          {phase.k === "variants" && (
            <section className="mt-4">
              <h2 className="text-lg font-extrabold">{t("search.pickVariant")}</h2>
              <ul className="mt-2 divide-y divide-hair rounded-[22px] border-2 border-ink bg-card">
                {phase.products.map((p) => (
                  <li key={p.id}>
                    <button type="button" onClick={() => pickVariant(p)} className="pressable flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left font-bold">
                      <span>
                        {p.brand} {p.name} · {p.variant}
                      </span>
                      <span className="text-ink-2">
                        {p.netQty} {p.netUnit}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* Fallbacks: always one tap away */}
        <nav aria-label={t("barcode.otherWays")} className="mt-6 grid gap-2 sm:grid-cols-2">
          <Link href="/scan" className="pressable flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-ink bg-card px-4 font-bold">
            <IconCamera size={20} /> {t("home.photoLabel")}
          </Link>
          <Link href="/search" className="pressable flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-ink bg-card px-4 font-bold">
            <IconSearch size={20} /> {t("home.search")}
          </Link>
        </nav>
        <p className="mt-4 text-[14px] text-ink-3">{t("barcode.sourceNote")}</p>
      </main>
    </>
  );
}
