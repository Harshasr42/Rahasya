"use client";
// RAHASYA Retail Connect — SIMULATED store (not a real POS). The cashier's barcode scan becomes the customer's
// nutrition summary: same lookup pipeline (catalogue → Open Food Facts), lookups queued 2 at a time, checkout never
// waits, unknown prices give a partial total, and the customer consents before WhatsApp opens for THEM to send.
// Session-only: nothing about the customer is stored or sent to a server.
import { saveFile } from "@/lib/saveFile";
import { publicOrigin } from "@/lib/apiUrl";
import { fixtureParam } from "@/fixtures/gate";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { BillInsights } from "@/components/BillInsights";
import { BillPhotoImport, type ConfirmedItem } from "@/components/BillPhotoImport";
import { ScanBarcodeButton } from "@/components/BarcodeScanSheet";
import { catalogueToCurrent } from "@/lib/productView";
import { searchCatalogue } from "@/lib/products";
import { matchByName, searchWord } from "@/retail/nameMatch";
import { Button, Wordmark } from "@/components/ui";
import { IconBarcode, IconCheck, IconClose, IconExternal, IconMinus, IconPlus } from "@/components/icons";
import { t } from "@/lib/i18n";
import { cleanBarcode, gtinValid } from "@/lib/productView";
import { knownLabel } from "@/lib/productName";
import { checkSanity } from "@/nutrition/sanity";
import {
  addLine,
  addBillLines,
  isBillLine,
  linkBarcode,
  applyLookup,
  parseRupees,
  restoreBill,
  serializeBill,
  setManualName,
  statsCsv,
  type LookupTicket,
  type StoreStats,
  basketSummary,
  billTotal,
  buildMessage,
  maskPhone,
  normalisePhone,
  removeLine,
  rupees,
  runQueue,
  setManualPrice,
  setQty,
  unitPrice,
  waLink,
  type Line,
  type Lookup,
} from "@/retail/basket";
import { ITEM_MASTER, STORE } from "@/retail/store";
import { liveRetailLookup } from "@/retail/liveLookup";

type Step = "bill" | "summary" | "consent" | "opened";
const NUTRIENT_SHORT: Record<string, string> = { energy: "Energy", total_sugars: "Sugar", sodium: "Sodium", saturated_fat: "Sat. fat", protein: "Protein" };

export function RetailScreen() {
  const params = useSearchParams();
  const sample = fixtureParam(params) === "retail";
  const [lines, setLines] = useState<Line[]>([]);
  const [step, setStep] = useState<Step>("bill");
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [stats, setStats] = useState<StoreStats>({ bills: 0, processed: 0, identified: 0, missing: 0, summaries: 0, consents: 0 });
  const [removed, setRemoved] = useState<{ line: Line; index: number } | null>(null);
  const [resumed, setResumed] = useState(false);
  const [linkErr, setLinkErr] = useState<{ id: string; message: string } | null>(null);
  const seq = useRef(0);
  const queue = useRef<LookupTicket[]>([]);
  const running = useRef(false);
  // S2: every lookup carries this bill's id and this page session's id; answers for another bill are dropped.
  const session = useRef(`s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);
  const billId = useRef(`b${Date.now().toString(36)}`);
  const live = useRef({ billId: billId.current, sessionId: session.current, lines });
  live.current = { billId: billId.current, sessionId: session.current, lines };
  const STORE_KEY = `rahasya.retail.bill.v1${sample ? ".sample" : ""}`;

  // A refresh keeps the bill (this tab only); the customer's number lives only in the consent form's memory.
  useEffect(() => {
    const r = restoreBill(sessionStorage.getItem(STORE_KEY));
    if (!r || r.lines.length === 0) return;
    billId.current = r.billId;
    seq.current = r.lines.length + 1;
    setLines(r.lines); // eslint-disable-line react-hooks/set-state-in-effect -- one-time restore from this tab's storage
    setResumed(true);
    for (const l of r.lines) if (l.lookup.k === "pending") queue.current.push({ billId: r.billId, sessionId: session.current, barcode: l.barcode });
    pump();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    try {
      if (lines.length) sessionStorage.setItem(STORE_KEY, serializeBill(billId.current, lines));
      else sessionStorage.removeItem(STORE_KEY);
    } catch {
      /* storage blocked: the bill lives for this page only */
    }
  }, [lines, STORE_KEY]);

  async function resolve(barcode: string): Promise<Lookup> {
    if (isBillLine({ barcode })) return resolveByName(live.current.lines.find((l) => l.barcode === barcode)?.manualName ?? "");
    if (sample) {
      const { sampleRetailLookup } = await import("@/fixtures/sampleRetail");
      await new Promise((r) => setTimeout(r, 350)); // visible "pending" state even offline
      return sampleRetailLookup(barcode);
    }
    return liveRetailLookup(barcode);
  }
  /** A bill line has no barcode: one clear catalogue match by name, or nothing (never a guess). */
  async function resolveByName(name: string): Promise<Lookup> {
    const word = searchWord(name);
    if (word.length < 2) return { k: "unidentified" };
    let products;
    if (sample) products = (await import("@/fixtures")).SAMPLE_CATALOGUE;
    else {
      const r = await searchCatalogue({ q: word });
      if (!r.ok) return { k: "failed", reason: r.message === "lookup.rateLimited" ? "rate_limited" : r.message === "app.offline" ? "offline" : "unavailable" };
      products = r.products;
    }
    const hit = matchByName(name, products);
    if (!hit) return { k: "unidentified" };
    const c = catalogueToCurrent(hit);
    if (!c.nutrients.some((n) => n.declaredValue !== null)) return { k: "no_nutrition", product: c.product };
    return { k: "nutrition", product: c.product, nutrients: c.nutrients, missing: c.missingEssentials ?? [], ingredients: c.ingredients ?? null, source: sample ? "sample" : "catalogue", byName: true };
  }
  function addFromBill(items: ConfirmedItem[]) {
    const start = seq.current;
    const next = addBillLines(lines, items, () => ++seq.current);
    setLines(next);
    live.current = { ...live.current, lines: next }; // the queue reads names before the next render
    for (const l of next.slice(lines.length)) queue.current.push({ billId: billId.current, sessionId: session.current, barcode: l.barcode });
    if (seq.current > start) pump();
  }
  function link(l: Line, raw: string) {
    const c = cleanBarcode(raw);
    if (!gtinValid(c)) return setLinkErr({ id: l.id, message: t("barcode.invalid") });
    setLinkErr(null);
    const isNew = !lines.some((x) => x.barcode === c);
    setLines((ls) => linkBarcode(ls, l.id, c, ITEM_MASTER));
    if (isNew) {
      queue.current.push({ billId: billId.current, sessionId: session.current, barcode: c });
      pump();
    }
  }
  // Bounded queue (2 at a time). Adding items and finishing the bill never wait on it.
  function pump() {
    if (running.current) return;
    running.current = true;
    const batch = queue.current.splice(0);
    runQueue(batch, async (ticket) => {
      if (ticket.billId !== live.current.billId) return; // the bill changed before this lookup started
      const lk = await resolve(ticket.barcode).catch((): Lookup => ({ k: "failed", reason: "unavailable" }));
      setLines((ls) => applyLookup({ ...live.current, lines: ls }, ticket, lk));
    }).finally(() => {
      running.current = false;
      if (queue.current.length) pump();
    });
  }
  function add(raw: string) {
    const c = cleanBarcode(raw);
    if (!gtinValid(c)) return setErr(t("barcode.invalid"));
    setErr(null);
    setCode("");
    const isNew = !lines.some((l) => l.barcode === c);
    setLines((ls) => addLine(ls, c, ITEM_MASTER, `l${++seq.current}`));
    if (isNew) {
      queue.current.push({ billId: billId.current, sessionId: session.current, barcode: c });
      pump();
    }
  }

  const total = billTotal(lines);
  const summary = useMemo(() => basketSummary(lines), [lines]);

  function finish() {
    setStats((s) => ({
      ...s,
      bills: s.bills + 1,
      processed: s.processed + lines.length,
      identified: s.identified + lines.filter((l) => l.lookup.k === "nutrition" || l.lookup.k === "no_nutrition").length,
      missing: s.missing + lines.filter((l) => l.lookup.k !== "nutrition").length,
      summaries: s.summaries + 1,
    }));
    setStep("summary");
  }
  function newBill() {
    billId.current = `b${Date.now().toString(36)}${seq.current}`;
    queue.current = [];
    setLines([]);
    setRemoved(null);
    setResumed(false);
    setStep("bill");
  }
  function remove(l: Line) {
    setRemoved({ line: l, index: lines.indexOf(l) });
    setLines((ls) => removeLine(ls, l.id));
  }
  function undo() {
    if (!removed) return;
    setLines((ls) => (ls.some((x) => x.barcode === removed.line.barcode) ? ls : [...ls.slice(0, removed.index), removed.line, ...ls.slice(removed.index)]));
    setRemoved(null);
  }
  function downloadCsv() {
    const day = new Date().toISOString().slice(0, 10);
    // saveFile: a download in the browser, the share sheet in the Android app (its WebView cannot download).
    void saveFile(`rahasya-store-counts-${day}.csv`, new Blob([statsCsv(stats, day)], { type: "text/csv" }));
  }

  return (
    <div className="min-h-full bg-bg">
      <header className="sticky top-inset z-30 border-b border-line bg-bg/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-2.5">
          <Link href="/" className="pressable -m-1 rounded-xl p-1" aria-label={t("app.name")}>
            <Wordmark />
          </Link>
          <span className="rounded-full border border-line bg-primary px-3 py-1 text-[13px] font-extrabold">{t("retail.badge")}</span>
        </div>
        <p role="note" className="border-t border-line bg-accent-wash px-4 py-1.5 text-center text-[13px] font-bold text-accent-ink">
          {t("retail.disclosure")}
          {sample && ` · ${t("app.sampleBadge")}`}
        </p>
      </header>

      <main className="page-in mx-auto w-full max-w-3xl px-4 pb-[calc(var(--nav-h)+2rem)] pt-4">
        {/* Partner dashboard strip (this session only, no customer data) */}
        <section aria-label={t("retail.dashboard")} className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {(
            [
              ["bills", stats.bills],
              ["processed", stats.processed],
              ["identified", stats.identified],
              ["missing", stats.missing],
              ["summaries", stats.summaries],
              ["consents", stats.consents],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="rounded-xl border border-line bg-surface px-2 py-2 text-center">
              <div className="num text-2xl font-extrabold">{v}</div>
              <div className="text-[11px] font-bold uppercase leading-tight tracking-[0.04em] text-ink-3">{t(`retail.stat.${k}`)}</div>
            </div>
          ))}
        </section>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 text-[12px] text-ink-3">
          <span>
            {STORE.name}, {STORE.city} · {t("retail.dashboardNote")}
          </span>
          <button type="button" onClick={downloadCsv} className="min-h-11 font-bold text-primary-ink underline">
            {t("retail.csv")}
          </button>
        </p>
        {resumed && (
          <p role="status" className="mt-2 rounded-xl bg-info-wash px-3 py-2 text-[14px]">
            {t("retail.resumed")}
          </p>
        )}

        {step === "bill" && (
          <section className="mt-5">
            <h1 className="text-3xl font-semibold">{t("retail.billTitle")}</h1>
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                add(code);
              }}
            >
              <label htmlFor="rb" className="sr-only">
                {t("retail.scanLabel")}
              </label>
              <input
                id="rb"
                inputMode="numeric"
                autoComplete="off"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/[^\d\s-]/g, ""))}
                placeholder={t("retail.scanLabel")}
                className="min-h-12 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-lg font-bold tracking-wider"
              />
              <Button type="submit">
                <IconBarcode size={20} /> {t("retail.add")}
              </Button>
            </form>
            <ScanBarcodeButton className="mt-2 min-h-11" label={t("retail.scanWithCamera")} onCode={add} />
            {err && (
              <p role="alert" className="mt-1 font-bold text-danger">
                {err}
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-1.5" aria-label={t("retail.quickAdd")}>
              {ITEM_MASTER.map((m) => (
                <button key={m.barcode} type="button" onClick={() => add(m.barcode)} className="pressable min-h-10 rounded-full border border-line-strong bg-surface px-3 text-[13px] font-bold">
                  + {m.name}
                </button>
              ))}
            </div>
            <BillPhotoImport onAdd={addFromBill} />

            <ul className="mt-4 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
              {lines.length === 0 && <li className="px-4 py-6 text-center text-ink-3">{t("retail.empty")}</li>}
              {lines.map((l) => {
                const p = unitPrice(l);
                return (
                  <li key={l.id} className="rise grid grid-cols-[1fr_auto] gap-2 px-4 py-3">
                    <div className="min-w-0">
                      <div className="truncate font-bold">{l.lookup.k === "nutrition" ? knownLabel(l.lookup.product) || l.item?.name || l.manualName : (l.item?.name ?? l.manualName ?? `${t("retail.unknownItem")} ${l.barcode}`)}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px]">
                        <StatusChip lookup={l.lookup} />
                        <span className="text-ink-3">{l.item?.category ?? t("retail.notInMaster")}</span>
                        {/^2\d{12}$/.test(l.barcode) && <span className="text-ink-3">{t("retail.storeCode")}</span>}
                        {!l.item && l.manualName && <span className="text-ink-3">{t(isBillLine(l) ? "retail.fromBill" : "retail.namedByHand")}</span>}
                      </div>
                      {!l.item && l.manualName && (l.lookup.k === "unidentified" || l.lookup.k === "no_nutrition" || l.lookup.k === "failed") && (
                        <form
                          className="mt-1.5"
                          onSubmit={(e) => {
                            e.preventDefault();
                            link(l, String(new FormData(e.currentTarget).get("code") ?? ""));
                          }}
                        >
                          <p className="text-[13px] text-ink-2">{t(isBillLine(l) ? "retail.billNoMatch" : "retail.tryBarcode")}</p>
                          <div className="mt-1 flex gap-1.5">
                            <input name="code" inputMode="numeric" aria-label={t("retail.linkBarcodeFor", { name: l.manualName ?? "" })} placeholder={t("retail.scanLabel")} className="min-w-0 flex-1 rounded-lg border border-line-strong bg-bg px-2 py-1 text-[14px]" />
                            <button type="submit" className="pressable min-h-9 rounded-lg border border-line-strong px-2 text-[13px] font-bold">
                              {t("retail.linkBarcode")}
                            </button>
                          </div>
                          <ScanBarcodeButton className="mt-1.5" label={t("retail.scanWithCamera")} onCode={(c) => link(l, c)} />
                          {linkErr?.id === l.id && (
                            <p role="alert" className="mt-1 text-[13px] font-bold text-danger">
                              {linkErr.message}
                            </p>
                          )}
                        </form>
                      )}
                      {!l.item && !isBillLine(l) && (
                        <label className="mt-1.5 flex items-center gap-1.5 text-[13px] font-bold">
                          {t("retail.manualName")}
                          <input
                            maxLength={60}
                            defaultValue={l.manualName ?? ""}
                            className="min-w-0 flex-1 rounded-lg border border-line-strong bg-bg px-2 py-1"
                            onBlur={(e) => setLines((ls) => setManualName(ls, l.id, e.target.value))}
                          />
                        </label>
                      )}
                      {!p && (
                        <label className="mt-1.5 flex items-center gap-1.5 text-[13px] font-bold">
                          {t("retail.manualPrice")} ₹
                          <input
                            inputMode="decimal"
                            className="w-20 rounded-lg border border-line-strong bg-bg px-2 py-1"
                            onBlur={(e) => {
                              if (!e.target.value.trim()) return;
                              const paise = parseRupees(e.target.value);
                              if (paise === null) return setErr(t("retail.priceInvalid"));
                              setErr(null);
                              setLines((ls) => setManualPrice(ls, l.id, paise));
                            }}
                          />
                        </label>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <div className="num text-lg font-extrabold">{p ? rupees(p.paise * l.qty) : t("retail.priceUnavailable")}</div>
                      {p?.origin === "manual" && <div className="text-[11px] text-ink-3">{t("retail.enteredManually")}</div>}
                      <div className="flex items-center gap-1">
                        <button type="button" aria-label={t("product.less")} disabled={l.qty <= 1} onClick={() => setLines((ls) => setQty(ls, l.id, l.qty - 1))} className="pressable grid size-9 place-items-center rounded-lg border border-line-strong disabled:opacity-40">
                          <IconMinus size={14} />
                        </button>
                        <span className="num w-6 text-center font-bold">{l.qty}</span>
                        <button type="button" aria-label={t("product.more")} disabled={l.qty >= 99} onClick={() => setLines((ls) => setQty(ls, l.id, l.qty + 1))} className="pressable grid size-9 place-items-center rounded-lg border border-line-strong disabled:opacity-40">
                          <IconPlus size={14} />
                        </button>
                        <button type="button" aria-label={t("retail.remove")} onClick={() => remove(l)} className="pressable grid size-9 place-items-center rounded-lg text-ink-3">
                          <IconClose size={14} />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            {removed && (
              <p role="status" className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-1">
                {t("retail.removed", { name: removed.line.item?.name ?? removed.line.manualName ?? removed.line.barcode })}
                <button type="button" onClick={undo} className="min-h-11 px-2 font-bold text-primary-ink underline">
                  {t("retail.undo")}
                </button>
              </p>
            )}
            <div className="mt-3 flex items-center justify-between rounded-2xl border border-primary/40 bg-primary-wash px-4 py-3 text-ink">
              <span className="font-bold">
                {t("retail.total")}
                {total.partial && <span className="ml-1 text-[12px] font-normal text-ink-2">({t("retail.partial", { n: total.unpriced })})</span>}
              </span>
              <span className="num text-2xl font-extrabold">{rupees(total.paise)}</span>
            </div>
            <p className="mt-1 text-[12px] text-ink-3">{t("retail.pricesSimulated")}</p>
            <Button className="mt-4 w-full" disabled={lines.length === 0} onClick={finish}>
              {t("retail.finish")}
            </Button>
          </section>
        )}

        {step !== "bill" && (
          <section className="mt-5">
            <h1 className="text-3xl font-semibold">{t("retail.summaryTitle")}</h1>
            <p className="mt-1 text-lg">
              {t("retail.summaryCounts", { total: summary.total, ok: summary.withNutrition, check: summary.needsChecking })}
            </p>
            <p className="mt-1 text-[14px] text-ink-2">{t("retail.summaryNote")}</p>
            <ul className="mt-3 space-y-2">
              {summary.products.map((p, i) => (
                <li key={p.barcode} className="rise rounded-[20px] border border-line bg-surface p-3" style={{ animationDelay: `${i * 70}ms` }}>
                  <div className="flex flex-col items-start gap-1 sm:flex-row sm:justify-between sm:gap-2">
                    <div className="font-extrabold">
                      {p.name}
                      {p.qty > 1 && <span className="font-normal text-ink-2"> · {t("retail.bought", { n: p.qty })}</span>}
                    </div>
                    <StatusChip lookup={lines[i].lookup} />
                  </div>
                  {lines[i].lookup.k === "nutrition" && checkSanity((lines[i].lookup as Extract<Lookup, { k: "nutrition" }>).nutrients, (lines[i].lookup as Extract<Lookup, { k: "nutrition" }>).ingredients ?? null).state === "suspicious" && (
                    <p className="mt-1 text-[13px] font-bold text-danger">{t("retail.suspicious")}</p>
                  )}
                  {p.status === "nutrition" ? (
                    <>
                      <div className="mt-2 grid grid-cols-5 gap-1 text-center">
                        {p.rows.map((r) => (
                          <div key={r.nutrientId} className="rounded-lg bg-muted px-1 py-1.5">
                            <div className="text-[10px] font-bold uppercase tracking-[0.04em] text-ink-3">{NUTRIENT_SHORT[r.nutrientId]}</div>
                            <div className="num text-[15px] font-extrabold">{r.per100 ?? "—"}</div>
                          </div>
                        ))}
                      </div>
                      <div className="mt-1 text-[12px] text-ink-3">
                        {t("retail.per100", { unit: p.basisUnit ?? "g" })}
                        {p.netQty && ` · ${t("retail.packOf", { qty: p.netQty })}`}
                        {p.missing.length > 0 && ` · ${t("retail.notAvailable", { list: p.missing.map((m) => NUTRIENT_SHORT[m]).join(", ") })}`}
                      </div>
                    </>
                  ) : (
                    <p className="mt-1 text-[14px] text-ink-2">{t("retail.unavailableLine")}</p>
                  )}
                </li>
              ))}
            </ul>

            <BillInsights lines={lines} sample={sample} store={STORE.name} />

            {step === "summary" && (
              <div className="mt-5 grid gap-2 sm:grid-cols-2">
                <Button onClick={() => setStep("consent")}>{t("retail.handToCustomer")}</Button>
                <Button variant="secondary" onClick={newBill}>
                  {t("retail.newBill")}
                </Button>
              </div>
            )}
            {step !== "summary" && (
              <Consent
                lines={lines}
                onOpened={() => {
                  setStats((s) => ({ ...s, consents: s.consents + 1 }));
                  setStep("opened");
                }}
                onCancel={() => setStep("summary")}
                opened={step === "opened"}
                onNewBill={newBill}
              />
            )}
          </section>
        )}
      </main>
    </div>
  );
}

function StatusChip({ lookup }: { lookup: Lookup }) {
  const map: Record<Lookup["k"], { cls: string; key: string }> = {
    pending: { cls: "border-ink-3 text-ink-2 animate-pulse", key: "retail.status.pending" },
    nutrition: { cls: "border-primary bg-primary-wash text-primary", key: "retail.status.nutrition" },
    no_nutrition: { cls: "border-danger bg-danger-wash text-danger", key: "retail.status.no_nutrition" },
    unidentified: { cls: "border-danger bg-danger-wash text-danger", key: "retail.status.unidentified" },
    failed: { cls: "border-primary bg-accent-wash text-ink", key: "retail.status.failed" },
  };
  const m = map[lookup.k];
  const src = lookup.k === "nutrition" ? (lookup.source === "open_food_facts" ? t("retail.src.off") : lookup.source === "sample" ? t("retail.src.sample") : t("retail.src.catalogue")) : null;
  return (
    <span className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${m.cls}`}>
      {lookup.k === "nutrition" && <IconCheck size={11} />}
      {t(m.key)}
      {src && ` · ${src}`}
      {lookup.k === "nutrition" && lookup.byName && ` · ${t("retail.byName")}`}
      {lookup.k === "failed" && ` · ${t(`retail.fail.${lookup.reason}`)}`}
    </span>
  );
}

function Consent({ lines, onOpened, onCancel, opened, onNewBill }: { lines: Line[]; onOpened: () => void; onCancel: () => void; opened: boolean; onNewBill: () => void }) {
  const [agree, setAgree] = useState(false);
  const [prices, setPrices] = useState(false);
  const [phone, setPhone] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  // S1: the number exists only in this component's memory. Cleared on share, cancel and new bill (unmount), and when
  // the page is hidden for unload or the back-forward cache.
  useEffect(() => {
    const wipe = () => (setPhone(""), setConfirmed(false));
    window.addEventListener("pagehide", wipe);
    return () => window.removeEventListener("pagehide", wipe);
  }, []);
  const e164 = normalisePhone(phone);
  const appUrl = typeof window !== "undefined" ? publicOrigin() : "";
  const message = buildMessage(lines, { includePrices: prices, storeName: STORE.name, appUrl });
  if (opened)
    return (
      <div className="rise mt-6 rounded-2xl border border-line bg-primary-wash p-4">
        <p className="font-extrabold">{t("retail.openedTitle")}</p>
        <p className="mt-1 text-[14px]">{t("retail.openedNote")}</p>
        <Button className="mt-3" variant="secondary" onClick={onNewBill}>
          {t("retail.newBill")}
        </Button>
      </div>
    );
  return (
    <section className="rise mt-6 rounded-[24px] border border-line bg-surface p-4" aria-labelledby="consent-h">
      <p className="text-[12px] font-extrabold uppercase tracking-[0.08em] text-accent-ink">{t("retail.customerReads")}</p>
      <h2 id="consent-h" className="text-2xl font-semibold">
        {t("retail.consentTitle")}
      </h2>
      <p className="mt-1 text-[15px]">{t("retail.consentExplain")}</p>
      <label className="mt-3 flex min-h-11 items-start gap-3 font-bold">
        <input type="checkbox" className="mt-1 size-5 accent-[var(--color-ink)]" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        {t("retail.consentAgree")}
      </label>
      <label className="flex min-h-11 items-start gap-3">
        <input type="checkbox" className="mt-1 size-5 accent-[var(--color-ink)]" checked={prices} onChange={(e) => setPrices(e.target.checked)} />
        {t("retail.consentPrices")}
      </label>
      <label htmlFor="ph" className="mt-2 block text-[13px] font-bold uppercase tracking-[0.06em] text-ink-3">
        {t("retail.phone")}
      </label>
      <input
        id="ph"
        inputMode="tel"
        autoComplete="off"
        value={phone}
        onChange={(e) => (setPhone(e.target.value), setConfirmed(false))}
        placeholder="98765 43210"
        className="mt-1 min-h-12 w-full rounded-xl border border-line bg-bg px-3 text-lg font-bold"
      />
      {phone && !e164 && <p className="mt-1 text-[13px] font-bold text-danger">{t("retail.phoneInvalid")}</p>}
      {e164 && (
        <label className="mt-2 flex min-h-11 items-start gap-3 font-bold">
          <input type="checkbox" className="mt-1 size-5 accent-[var(--color-ink)]" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          {t("retail.confirmNumber", { number: maskPhone(e164) })}
        </label>
      )}
      <details className="mt-3 rounded-xl border border-line bg-bg p-3">
        <summary className="cursor-pointer font-bold">{t("retail.preview")}</summary>
        <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap font-[inherit] text-[13px]">{message}</pre>
      </details>
      <p className="mt-3 text-[13px] text-ink-2">{t("retail.noAutoSend")}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <a
          aria-disabled={!(agree && e164 && confirmed)}
          href={agree && e164 && confirmed ? waLink(e164, message) : undefined}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            e.preventDefault();
            if (!(agree && e164 && confirmed)) return;
            window.open(waLink(e164, message), "_blank", "noopener,noreferrer");
            setPhone("");
            setConfirmed(false);
            onOpened();
          }}
          className={`pressable flex min-h-14 items-center justify-center gap-2 rounded-xl border px-4 text-lg font-extrabold ${agree && e164 && confirmed ? "border-primary bg-primary text-bg" : "cursor-not-allowed border-line bg-muted text-ink-3"}`}
        >
          {t("retail.openWhatsApp")} <IconExternal size={16} />
        </a>
        <Button variant="secondary" onClick={onCancel}>
          {t("retail.cancel")}
        </Button>
      </div>
    </section>
  );
}
