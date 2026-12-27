"use client";
// What a scan opens when nobody has the nutrition yet: one clear next step (snap the back label), then the small-pack and
// no-label photos, then every other way. Photos live in memory only. Signing in happens here, before the camera opens,
// so no photo is lost; the barcode and what is known are kept by the caller in app state (CaptureState).
import { useEffect, useRef, useState } from "react";
import type { CaptureState } from "./AppState";
import { CandidateCard } from "./IdentityCandidates";
import { IconBarcode, IconCamera, IconPencil, IconSearch } from "./icons";
import { SignInGate } from "./SignInGate";
import { Turnstile, type TurnstileHandle } from "./Turnstile";
import { Alert, Button, Expander, NavRow, Skeleton, TextField } from "./ui";
import { hasSession, liveConfigured } from "@/lib/browser";
import { prepareImage } from "@/lib/camera";
import { t } from "@/lib/i18n";
import { estimateFood, estimatePhoto, labelForm, photoError, readLabel, willShare, type Estimate, type Food } from "@/lib/nutrition-resolver/client";
import { labelToCurrent } from "@/lib/nutrition-resolver/toCurrent";
import type { Current } from "@/lib/productView";
import type { QualityIssue } from "@/lib/quality";

/** label: the nutrition table. front: a small pack without one. other: an ingredient list or the food itself. */
type Shot = "label" | "front" | "other";
type Step =
  | { k: "start" }
  | { k: "sign_in"; next: Shot | "web" }
  | { k: "warn"; shot: Shot; blob: Blob; issues: QualityIssue[] }
  | { k: "busy"; message: string }
  | { k: "foods"; foods: Food[]; searched: boolean };

const HINTS = ["blur", "dark", "glare", "resolution", "tilted", "no_table"];
const DOUBTFUL: readonly QualityIssue[] = ["blur", "dark"]; // the two the app shows elsewhere (G6)

export function LabelCapture({
  capture: c,
  sample,
  onOpen,
  onReview,
  onFront,
  onRetry,
  onWeb,
  onRetype,
  onManual,
  onReject,
  onShowCandidates,
}: {
  capture: CaptureState;
  /** Sample mode never sends a photo: the label step is the recorded one on the Scan screen. */
  sample: boolean;
  onOpen: (current: Current) => void;
  /** Read, but something is doubtful: the user checks the values first. */
  onReview: (current: Current) => void;
  onFront: (front: CaptureState["front"]) => void;
  onRetry: () => void;
  onWeb: () => void;
  onRetype: () => void;
  onManual: () => void;
  onReject?: () => void;
  onShowCandidates?: () => void;
}) {
  const live = !sample && liveConfigured();
  const [step, setStep] = useState<Step>({ k: "start" });
  const [problem, setProblem] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [query, setQuery] = useState("");
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const shot = useRef<Shot>("label");
  const turnstile = useRef<TurnstileHandle>(null);
  const token = useRef<string | null>(null);
  const checkFailed = useRef(false);
  /** A label photo waiting for the human check that /api/extract needs. */
  const waiting = useRef<Blob | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    let on = true;
    if (live) void hasSession().then((s) => on && setSignedIn(s), () => undefined);
    return () => {
      on = false;
      abort.current?.abort();
      waiting.current = null;
    };
  }, [live]);

  // The panel opens under the camera and the typed number: bring it into view, or the next step stays off screen.
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    panel.current?.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "auto" });
  }, []);

  const fail = (message: string) => {
    setProblem(message);
    setStep({ k: "start" });
  };
  const begin = () => {
    abort.current?.abort();
    abort.current = new AbortController();
    return abort.current.signal;
  };
  function cancel() {
    abort.current?.abort();
    waiting.current = null;
    setStep({ k: "start" });
  }

  function ask(next: Shot, from: "camera" | "gallery" = "camera") {
    setProblem(null);
    shot.current = next;
    if (!signedIn) return setStep({ k: "sign_in", next });
    (from === "camera" ? camera : gallery).current?.click();
  }
  function web() {
    setProblem(null);
    if (signedIn) onWeb();
    else setStep({ k: "sign_in", next: "web" });
  }

  async function picked(file: File | undefined) {
    if (!file) return;
    const kind = shot.current;
    setProblem(null);
    setStep({ k: "busy", message: "scan.checkingPhoto" });
    const signal = begin();
    const r = await prepareImage(file);
    if (signal.aborted) return;
    if (!r.ok) return fail(`scan.reject.${r.reason}`);
    const issues = r.warnings.filter((w) => DOUBTFUL.includes(w));
    if (issues.length) return setStep({ k: "warn", shot: kind, blob: r.blob, issues });
    send(kind, r.blob);
  }

  function send(kind: Shot, blob: Blob) {
    if (kind !== "label") return void estimate((signal) => estimatePhoto(blob, c.code, c.front, signal), "capture.busy.photo", blob);
    if (token.current) return void decode(blob);
    if (checkFailed.current) return fail("capture.err.check");
    waiting.current = blob;
    setStep({ k: "busy", message: "scan.gettingReady" });
  }
  function onToken(tk: string | null) {
    token.current = tk;
    const blob = waiting.current;
    if (!tk || !blob) return;
    waiting.current = null;
    void decode(blob);
  }
  function onCheckError() {
    checkFailed.current = true;
    if (!waiting.current) return;
    waiting.current = null;
    fail("capture.err.check");
  }

  async function decode(blob: Blob) {
    const signal = begin();
    setStep({ k: "busy", message: "scan.reading" });
    try {
      const r = await readLabel(labelForm({ nutrition: blob }, token.current!, c.code), signal);
      if (signal.aborted) return;
      if (r.status === "retake") return fail(r.issues.some((i) => HINTS.includes(i)) ? `scan.hint.${r.issues.find((i) => HINTS.includes(i))}` : "scan.retakeMessage");
      const current = labelToCurrent(r, c.code);
      if (r.accepted) onOpen(current);
      else onReview(current);
    } catch (e) {
      if (!signal.aborted) failed(photoError(e), "label");
    } finally {
      token.current = null;
      turnstile.current?.reset(); // a token works once
    }
  }
  function failed(e: { message: string; signIn?: boolean }, next: Shot) {
    if (!e.signIn) return fail(e.message);
    setSignedIn(false);
    setProblem(e.message);
    setStep({ k: "sign_in", next });
  }

  async function estimate(run: (signal: AbortSignal) => Promise<Estimate>, message: string, blob: Blob | null = null) {
    const signal = begin();
    setProblem(null);
    setStep({ k: "busy", message });
    const r = await run(signal).catch(() => null); // only a cancelled request throws
    if (!r || signal.aborted) return;
    switch (r.k) {
      case "product":
        return onOpen(r.current);
      case "foods":
        return setStep({ k: "foods", foods: r.foods, searched: !blob });
      case "need_ingredients":
        onFront(r.front);
        return setStep({ k: "start" });
      case "use_label_reader":
        return blob ? send("label", blob) : fail("capture.retake");
      case "retake":
        return fail("capture.retake");
      case "cannot_estimate":
        return fail("capture.cannotEstimate");
      case "error":
        return failed(r, shot.current);
    }
  }

  const title = c.front ? "capture.needIngredients.title" : `capture.title.${c.kind}`;
  const body = c.front ? "capture.needIngredients.body" : `capture.body.${c.kind}`;
  const scanHref = `/scan?barcode=${encodeURIComponent(c.code)}`;
  const idle = step.k === "start";

  return (
    <section ref={panel} aria-labelledby="cap-h" data-capture={c.kind} className="rise scroll-mt-24 overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-soft)]">
      <div className="flex flex-col gap-3 p-4">
        <div>
          <h2 id="cap-h" className="text-lg font-semibold leading-snug text-balance">
            {t(title, { name: [c.front?.brand, c.front?.name].filter(Boolean).join(" ") })}
          </h2>
          <p className="mt-1 break-words text-[15px] text-ink-2">{t(body, { code: c.code })}</p>
        </div>
        {c.known && !c.front && (
          <ul>
            <CandidateCard entry={c.known.entry} />
          </ul>
        )}
        {(problem ?? c.message) && <Alert>{t((problem ?? c.message)!)}</Alert>}

        {step.k === "sign_in" && (
          <SignInGate
            title={t("capture.signIn.title")}
            body={t("capture.signIn.body")}
            onSignedIn={() => {
              setSignedIn(true);
              setProblem(null);
              setStep({ k: "start" });
              if (step.next === "web") onWeb();
            }}
          />
        )}
        {step.k === "busy" && (
          <div aria-busy="true">
            <div className="flex items-center justify-between gap-3">
              <p role="status" className="font-bold">
                {t(step.message)}
              </p>
              <Button variant="ghost" onClick={cancel}>
                {t("scan.cancel")}
              </Button>
            </div>
            <Skeleton className="mt-2 h-5 w-2/3" />
          </div>
        )}
        {step.k === "warn" && (
          <div role="group" aria-labelledby="cap-warn">
            <p id="cap-warn" className="font-bold">
              {t("scan.warnLead")}
            </p>
            <p className="text-[15px] text-ink-2">{step.issues.map((i) => t(`scan.hint.${i}`)).join(" ")}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button onClick={() => ask(step.shot)}>{t("scan.retakePhoto")}</Button>
              <Button variant="secondary" onClick={() => send(step.shot, step.blob)}>
                {t("scan.useAnyway")}
              </Button>
            </div>
          </div>
        )}
        {step.k === "foods" && (
          <div>
            <h3 className="font-bold">{t(step.foods.length ? "capture.foods.pick" : "capture.foods.none")}</h3>
            <ul className="mt-1 divide-y divide-line">
              {step.foods.map((f) => (
                <li key={f.id}>
                  <button type="button" onClick={() => void estimate((signal) => estimateFood({ foodId: f.id }, null, signal), "capture.busy.estimate")} className="pressable min-h-12 w-full py-2 text-left font-bold text-primary-ink">
                    {f.name}
                  </button>
                </li>
              ))}
            </ul>
            <FoodSearch query={query} onQuery={setQuery} onSearch={() => void estimate((signal) => estimateFood({ query }, null, signal), "capture.busy.foods")} />
            <Button variant="ghost" className="mt-1" onClick={() => setStep({ k: "start" })}>
              {t("capture.back")}
            </Button>
          </div>
        )}

        {idle && (
          <>
            {!live ? (
              <NavRow href={sample ? `/scan?fixture=clear&barcode=${encodeURIComponent(c.code)}` : scanHref} icon={<IconCamera size={22} />} title={t("capture.snapLabel")} />
            ) : c.front ? (
              <Button className="w-full" onClick={() => ask("other")}>
                <IconCamera size={20} /> {t("capture.snapIngredients")}
              </Button>
            ) : (
              <Button className="w-full" onClick={() => ask("label")}>
                <IconCamera size={20} /> {t("capture.snapLabel")}
              </Button>
            )}
            {c.retry && (
              <Button variant="secondary" className="w-full" onClick={onRetry}>
                {t("app.retry")}
              </Button>
            )}
            {live && (
              <>
                {!c.front && (
                  <button type="button" onClick={() => ask("label", "gallery")} className="pressable min-h-11 font-bold text-primary-ink underline">
                    {t("scan.chooseGallery")}
                  </button>
                )}
                <p className="text-[14px] text-ink-3">
                  {t("scan.photoNotice")}
                  {willShare(c.code) && ` ${t("capture.shareNotice")}`}
                </p>
              </>
            )}
          </>
        )}
      </div>

      {idle && (
        <div className="divide-y divide-line border-t border-line">
          {live && !c.front && <NavRow onClick={() => ask("front")} icon={<IconCamera size={22} />} title={t("capture.smallPack")} note={t("capture.smallPackNote")} />}
          {live && !c.front && <NavRow onClick={() => ask("other")} icon={<IconCamera size={22} />} title={t("capture.noLabel")} note={t("capture.noLabelNote")} />}
          {c.front && <NavRow onClick={() => onFront(null)} icon={<IconCamera size={22} />} title={t("capture.startOver")} />}
          {onReject && <NavRow onClick={onReject} icon={<IconSearch size={22} />} title={t("identity.notMine")} />}
          <Expander label={t("capture.otherWays")} className="px-4 py-1">
            <div className="-mx-4 divide-y divide-line">
              {onShowCandidates && <NavRow onClick={onShowCandidates} icon={<IconSearch size={22} />} title={t("recovery.backToCandidates")} note={t("recovery.backToCandidatesNote")} />}
              {live && (c.web === "sign_in" || c.web === "available") && <NavRow onClick={web} icon={<IconSearch size={22} />} title={t("capture.web")} note={t("capture.webNote")} />}
              <NavRow href="/search" icon={<IconSearch size={22} />} title={t("recovery.search")} note={t("recovery.searchNote")} />
              <NavRow onClick={onRetype} icon={<IconBarcode size={22} />} title={t("recovery.retype")} note={t("recovery.retypeNote")} />
              <NavRow onClick={onManual} icon={<IconPencil size={22} />} title={t("recovery.manualIdentity")} note={t("recovery.manualIdentityNote")} />
              <NavRow href={`${scanHref}&manual=1`} icon={<IconPencil size={22} />} title={t("recovery.manual")} note={t("recovery.manualNote")} />
              {live && (
                <div className="px-4 pb-3">
                  <FoodSearch query={query} onQuery={setQuery} onSearch={() => void estimate((signal) => estimateFood({ query }, null, signal), "capture.busy.foods")} />
                </div>
              )}
            </div>
          </Expander>
        </div>
      )}

      {/* The camera input forces the camera; the gallery one must not (a phone would reopen the camera). */}
      <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" aria-label={t("scan.takePhoto")} tabIndex={-1} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void picked(f); }} />
      <input ref={gallery} type="file" accept="image/*" className="sr-only" aria-label={t("scan.chooseGallery")} tabIndex={-1} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void picked(f); }} />
      {live && signedIn && (
        <div className="flex max-w-full justify-center overflow-hidden">
          <Turnstile quiet ref={turnstile} onToken={onToken} onError={onCheckError} />
        </div>
      )}
    </section>
  );
}

/** A food by name: free and without signing in. */
function FoodSearch({ query, onQuery, onSearch }: { query: string; onQuery: (q: string) => void; onSearch: () => void }) {
  return (
    <form
      className="mt-2 flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (query.trim().length > 1) onSearch();
      }}
    >
      <TextField className="min-w-0 flex-1" label={t("capture.foods.label")} placeholder={t("capture.foods.placeholder")} value={query} maxLength={60} autoComplete="off" onChange={(e) => onQuery(e.target.value)} />
      <Button type="submit" variant="secondary" disabled={query.trim().length < 2}>
        {t("capture.foods.find")}
      </Button>
    </form>
  );
}
