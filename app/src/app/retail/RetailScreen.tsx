"use client";
// RAHASYA Retail Connect: a shop's quick counter, not a POS or a GST invoice. This file is the shell: which view shows,
// barcode-gun scans, and held bills. The bill itself lives in src/retail/useBill.ts; the demo shop exists in sample mode only.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button, ConfirmDialog, ScreenLoader, Sheet, Sym } from "@/components/ui";
import { fixtureParam } from "@/fixtures/gate";
import { t } from "@/lib/i18n";
import { scanFeedback } from "@/lib/scanFeedback";
import { payable, rupees } from "@/retail/basket";
import { timeOf } from "@/retail/bills";
import { STORE } from "@/retail/store";
import { lineName, useBill, type Counter } from "@/retail/useBill";
import { createWedge, isTypingTarget } from "@/retail/wedge";
import { CounterView } from "./CounterView";
import { DoneView } from "./DoneView";
import { Summary } from "./Summary";
import { TodayView } from "./TodayView";

type View = "counter" | "summary" | "done" | "today" | "paid-summary";
const VIEWS: readonly string[] = ["summary", "done", "today", "paid-summary"];
/** The view is in the address, so the back button returns to the bill. No server round-trip: works offline. */
function go(view: View) {
  const u = new URL(window.location.href);
  if (view === "counter") u.searchParams.delete("view");
  else u.searchParams.set("view", view);
  window.history[view === "counter" ? "replaceState" : "pushState"](null, "", u);
}

// The shop's own FSSAI licence number, shown on the Done screen. Kept on this device.
const FSSAI_KEY = "rahasya.retail.fssai.v1";
const fssaiListeners = new Set<() => void>();
const readFssai = () => {
  try {
    const v = localStorage.getItem(FSSAI_KEY) ?? "";
    return /^\d{14}$/.test(v) ? v : "";
  } catch {
    return "";
  }
};
function saveFssai(v: string): boolean {
  try {
    localStorage.setItem(FSSAI_KEY, v);
    fssaiListeners.forEach((f) => f());
    return true;
  } catch {
    return false;
  }
}

/** Puts a text box back to what it held, in a way React notices. */
function restoreBox(el: HTMLInputElement | HTMLTextAreaElement, text: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, text);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

export function RetailScreen() {
  const params = useSearchParams();
  const sample = fixtureParam(params) === "retail";
  const store = sample ? STORE.name : t("retail.yourShop");
  const counter = useBill(sample);
  const fssai = useSyncExternalStore((f) => (fssaiListeners.add(f), () => fssaiListeners.delete(f)), readFssai, () => "");
  const [err, setErr] = useState(false);
  const [camera, setCamera] = useState(false);
  const [heldOpen, setHeldOpen] = useState(false);
  const wanted = params.get("view") ?? "";
  const view: View = !VIEWS.includes(wanted) || ((wanted === "done" || wanted === "paid-summary") && !counter.last) ? "counter" : (wanted as View);

  /** A scan always goes to the bill, whatever is on screen. */
  function scan(raw: string): boolean {
    const r = counter.add(raw);
    scanFeedback(r === "ok");
    setErr(r === "invalid");
    if (r !== "invalid" && view !== "counter") go("counter");
    return r !== "invalid";
  }
  const scanRef = useRef(scan);
  useEffect(() => {
    scanRef.current = scan;
  });
  // A barcode gun types fast digits + Enter wherever the cursor is: caught before the box or button there reacts.
  useEffect(() => {
    const gun = createWedge();
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const box = isTypingTarget(e.target) && (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) ? e.target : null;
      const r = gun(e.key, e.timeStamp, box ? box.value : null);
      if (!r.code) return;
      e.preventDefault();
      e.stopPropagation();
      if (box && r.restore !== null) restoreBox(box, r.restore);
      scanRef.current(r.code);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const lines = counter.cur.lines;
  return (
    <div className={`flex flex-col bg-bg ${view === "counter" ? "h-[calc(100dvh-var(--inset-t))] min-h-[30rem]" : "min-h-full flex-1"}`}>
      <header className="sticky top-inset z-30 shrink-0 border-b border-line bg-bg">
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-2">
          <Link href="/" className="pressable grid size-11 shrink-0 place-items-center rounded-full bg-primary text-on-primary" aria-label={t("retail.c.home")}>
            <Sym name="eco" className="text-[20px]" />
          </Link>
          <h1 className="min-w-0 flex-1 text-title-lg leading-tight">{t("retail.billTitle")}</h1>
          {counter.held.length > 0 && (
            <button type="button" onClick={() => setHeldOpen(true)} className="pressable min-h-11 shrink-0 rounded-full bg-accent-wash px-3 text-[14px] font-bold text-on-warning-container">
              {t("retail.c.held", { n: counter.held.length })}
            </button>
          )}
          <button type="button" onClick={() => go(view === "counter" ? "today" : "counter")} className="pressable min-h-11 shrink-0 rounded-full border border-line-strong px-3 text-[14px] font-bold">
            {t(view === "counter" ? "retail.c.today" : "retail.c.back")}
          </button>
        </div>
        {sample && (
          <p role="note" className="bg-accent-wash px-4 py-1 text-center text-[12px] font-bold text-on-warning-container">
            {t("app.sampleBadge")} · {t("retail.pricesSimulated")}
          </p>
        )}
        {counter.saveFailed && (
          <p role="alert" className="bg-danger-wash px-4 py-1.5 text-center text-[14px] font-bold text-danger">
            {t("retail.c.notSaved")}
          </p>
        )}
      </header>

      {!counter.ready ? (
        <ScreenLoader />
      ) : view === "counter" ? (
        <CounterView
          counter={counter}
          sample={sample}
          store={store}
          err={err}
          camera={camera}
          setCamera={setCamera}
          onScan={scan}
          onPay={(by) => counter.pay(by) && go("done")}
          onSummary={() => {
            counter.openedSummary();
            go("summary");
          }}
        />
      ) : (
        <main className="mx-auto w-full max-w-3xl px-4 pb-[calc(2rem+var(--inset-b))] pt-4">
          {view === "summary" && <Summary key="open" lines={lines} sample={sample} store={store} edit={counter} onShared={counter.shared} />}
          {view === "paid-summary" && <Summary key="paid" lines={counter.last!.lines} sample={sample} store={store} edit={null} onShared={counter.shared} />}
          {view === "done" && (
            <DoneView
              bill={counter.last!.bill}
              lines={counter.last!.lines}
              sample={sample}
              store={store}
              fssai={fssai}
              onNew={() => go("counter")}
              onSummary={() => go("paid-summary")}
              onEdit={() => {
                counter.reopen(counter.last!.bill.id);
                go("counter");
              }}
            />
          )}
          {view === "today" && (
            <TodayView
              counter={counter}
              fssai={fssai}
              onFssai={saveFssai}
              onReopen={(id) => {
                counter.reopen(id);
                go("counter");
              }}
            />
          )}
        </main>
      )}
      {heldOpen && (
        <HeldSheet
          counter={counter}
          onClose={() => setHeldOpen(false)}
          onResume={(id) => {
            counter.resume(id);
            setHeldOpen(false);
            go("counter");
          }}
        />
      )}
    </div>
  );
}

function HeldSheet({ counter, onResume, onClose }: { counter: Counter; onResume: (id: string) => void; onClose: () => void }) {
  const [dropping, setDropping] = useState<string | null>(null);
  return (
    <Sheet title={t("retail.c.heldTitle")} onClose={onClose}>
      <ul className="divide-y divide-line">
        {counter.held.map((b) => (
          <li key={b.id} className="flex items-center justify-between gap-2 py-2">
            <span className="num min-w-0 flex-1">
              <span className="font-bold">{rupees(payable(b.lines).payablePaise)}</span> · {t("retail.c.billLine", { n: b.lines.length, time: timeOf(b.startedAt) })}
              <span className="block truncate text-[13px] text-ink-2">{b.lines.map((l) => lineName(l) || l.barcode).join(", ")}</span>
            </span>
            <button type="button" onClick={() => setDropping(b.id)} className="min-h-11 shrink-0 px-1 text-[14px] font-bold text-danger underline">
              {t("retail.remove")}
            </button>
            <Button className="shrink-0" onClick={() => onResume(b.id)}>
              {t("retail.c.resume")}
            </Button>
          </li>
        ))}
      </ul>
      {counter.held.length === 0 && <p className="text-ink-2">{t("retail.c.noHeld")}</p>}
      {dropping && (
        <ConfirmDialog
          destructive
          title={t("retail.c.dropTitle")}
          body={t("retail.c.dropBody")}
          confirmLabel={t("retail.remove")}
          onCancel={() => setDropping(null)}
          onConfirm={() => {
            counter.discard(dropping);
            setDropping(null);
          }}
        />
      )}
    </Sheet>
  );
}
