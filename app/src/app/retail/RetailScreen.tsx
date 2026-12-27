"use client";
// RAHASYA Retail Connect — a shop counter, not a POS (the demo shop and its prices exist in sample mode only). The cashier's barcode scan becomes the customer's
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
import { BillQr } from "@/components/BillQr";
import { BillPhotoImport, type ConfirmedItem } from "@/components/BillPhotoImport";
import { ScanBarcodeButton } from "@/components/BarcodeScanSheet";
import { catalogueToCurrent } from "@/lib/productView";
import { apiUrl } from "@/lib/apiUrl";
import { bearer } from "@/lib/browser";
import { keyOf, recordRecent, setSaved } from "@/lib/recents";
import { WhoIsThisFor } from "@/components/WhoIsThisFor";
import { candidateLabel, identifyBill, type IdentifyResult, type MatchCandidate } from "@/retail/billIdentify";
import { atAGlance, buildMessage, glanceText, isConfirmed, itemCard, purchase, purchaseText } from "@/retail/billView";
import { Button, Sheet, Wordmark } from "@/components/ui";
import { IconBarcode, IconCheck, IconClose, IconExternal, IconMinus, IconPlus } from "@/components/icons";
import { currentLang, t, type Lang } from "@/lib/i18n";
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
  confirmedBy,
  statsCsv,
  type LookupTicket,
  type StoreStats,
  billTotal,
  setLineLookup,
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
  type RecordSource,
} from "@/retail/basket";
import { ITEM_MASTER, STORE } from "@/retail/store";
import { liveRetailLookup, lookupOf } from "@/retail/liveLookup";
import { createItemCache, idbItemBackend } from "@/retail/itemCache";
import { isTypingTarget, wedgeKey, wedgeStart } from "@/retail/wedge";

type Step = "bill" | "summary" | "consent" | "opened";
const freshId = (prefix: string) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const SRC_KEY: Record<RecordSource, string> = { open_food_facts: "retail.src.off", catalogue: "retail.src.catalogue", community: "retail.src.community", sample: "retail.src.sample" };
const VALUES_KEY: Record<RecordSource, string> = { open_food_facts: "retail.r.valuesOff", catalogue: "retail.r.valuesCatalogue", community: "retail.r.valuesCommunity", sample: "retail.r.valuesSample" };
const NUTRIENT_SHORT: Record<string, string> = { energy: "Energy", total_sugars: "Sugar", sodium: "Sodium", saturated_fat: "Sat. fat", protein: "Protein" };

export function RetailScreen() {
  const params = useSearchParams();
  const sample = fixtureParam(params) === "retail";
  const store = sample ? STORE.name : t("retail.yourShop");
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
  // Set once on mount (ids are not computed during render).
  const session = useRef("");
  const billId = useRef("");
  /** Label of the candidate the user confirmed, per line (shown if the record then turns out to have no nutrition). */
  const chosen = useRef<Record<string, string>>({});
  /** What async lookups read: kept in step with each render (and set directly where a lookup starts before it). */
  const live = useRef({ billId: "", sessionId: "", lines });
  useEffect(() => {
    live.current = { billId: billId.current, sessionId: session.current, lines };
  });
  const STORE_KEY = `rahasya.retail.bill.v1${sample ? ".sample" : ""}`;
  // Local store-item cache (product + price only): repeat lookups answer from memory; never holds customer data.
  const cache = useRef(createItemCache(null));
  const master = () => [...cache.current.all(), ...(sample ? ITEM_MASTER : [])]; // the shop's own price first
  const addRef = useRef<(raw: string) => void>(() => {});

  async function resolve(barcode: string): Promise<Lookup> {
    if (sample) {
      const { sampleRetailLookup } = await import("@/fixtures/sampleRetail");
      await new Promise((r) => setTimeout(r, 350)); // visible "pending" state even offline
      return sampleRetailLookup(barcode);
    }
    return liveRetailLookup(barcode);
  }
  /**
   * Bill lines have no barcode: their names go to /api/retail/identify (sample mode: the same pure matcher on the sample
   * catalogue) and come back as CANDIDATES. Lines the server could not finish (busy) are retried later, at most 3 times.
   */
  async function identify(targets: Line[], tries = 0) {
    const todo = targets.filter((l) => l.manualName);
    if (!todo.length) return;
    const bill = billId.current;
    const input = todo.map((l) => ({ name: l.manualName!, suggestedName: l.bill?.suggestedName ?? null, packText: l.bill?.packText ?? null, isFood: l.bill?.isFood ?? null }));
    let results: IdentifyResult[] = [];
    let failure: Extract<Lookup, { k: "failed" }>["reason"] | null = null;
    if (sample) {
      const cat = (await import("@/fixtures")).SAMPLE_CATALOGUE;
      results = await identifyBill(input, { catalogue: async () => cat, off: async () => ({ kind: "ok", candidates: [] }) });
    } else {
      for (let i = 0; i < input.length && !failure; i += 40) {
        try {
          const res = await fetch(apiUrl("/api/retail/identify"), { method: "POST", headers: { "Content-Type": "application/json", ...(await bearer()) }, body: JSON.stringify({ lines: input.slice(i, i + 40) }), cache: "no-store" });
          const body = (await res.json().catch(() => null)) as { results?: IdentifyResult[] } | null;
          if (res.ok && Array.isArray(body?.results)) results.push(...body.results);
          else failure = res.status === 429 ? "rate_limited" : res.status === 503 ? "service_unavailable" : "unavailable";
        } catch {
          failure = "offline";
        }
      }
    }
    if (bill !== billId.current) return; // a new bill started meanwhile
    const byId = new Map(todo.map((l, i) => [l.id, results[i]]));
    const waiting = (l: Line) => l.lookup.k === "pending" || (l.lookup.k === "match" && l.lookup.status === "pending_retry");
    setLines((ls) =>
      ls.map((l) => {
        if (!byId.has(l.id) || !waiting(l)) return l;
        const r = byId.get(l.id);
        return { ...l, lookup: r ? { k: "match", status: r.status, candidates: r.candidates, tries } : { k: "failed", reason: failure ?? "unavailable" } };
      }),
    );
    const again = todo.filter((l) => byId.get(l.id)?.status === "pending_retry");
    if (again.length && tries < 2) setTimeout(() => void identify(live.current.lines.filter((l) => again.some((a) => a.id === l.id) && waiting(l)), tries + 1), 20_000);
  }
  function addFromBill(items: ConfirmedItem[]) {
    const next = addBillLines(lines, items, () => ++seq.current);
    setLines(next);
    live.current = { ...live.current, lines: next };
    void identify(next.slice(lines.length));
  }
  /** The user tapped Yes on a candidate: only now is it used. Identity is "user"; the values keep their own source. */
  function confirmCandidate(l: Line, c: MatchCandidate) {
    const label = candidateLabel(c);
    chosen.current[l.id] = label;
    if (c.catalogue) {
      const found = lookupOf(catalogueToCurrent(c.catalogue), c.catalogue.isSample);
      const lk: Lookup = found.k === "nutrition" ? found : { k: "identified_no_record", label };
      setLines((ls) => setLineLookup(ls, l.id, lk, "user"));
    } else if (c.barcode && gtinValid(c.barcode)) link(l, c.barcode, "user");
    else setLines((ls) => setLineLookup(ls, l.id, { k: "identified_no_record", label }, "user"));
  }
  function link(l: Line, raw: string, by: "barcode" | "user" = "barcode") {
    const c = cleanBarcode(raw);
    if (!gtinValid(c)) return setLinkErr({ id: l.id, message: t("barcode.invalid") });
    setLinkErr(null);
    const isNew = !lines.some((x) => x.barcode === c);
    setLines((ls) => linkBarcode(ls, l.id, c, master(), by));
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
      let lk = await resolve(ticket.barcode).catch((): Lookup => ({ k: "failed", reason: "unavailable" }));
      const line = live.current.lines.find((x) => x.barcode === ticket.barcode);
      // The user said what it is, but discovery has no record: say exactly that, never "not found" for the product.
      if (line?.identityConfirmedBy === "user" && lk.k === "unidentified") lk = { k: "identified_no_record", label: chosen.current[line.id] ?? line.manualName ?? "" };
      setLines((ls) => applyLookup({ ...live.current, lines: ls }, ticket, lk));
    }).finally(() => {
      running.current = false;
      if (queue.current.length) pump();
    });
  }
  // A refresh keeps the bill (this tab only); the customer's number lives only in the consent form's memory.
  useEffect(() => {
    session.current = freshId("s");
    billId.current = freshId("b");
    live.current = { ...live.current, billId: billId.current, sessionId: session.current };
    const r = restoreBill(sessionStorage.getItem(STORE_KEY));
    if (!r || r.lines.length === 0) return;
    billId.current = r.billId;
    live.current = { billId: r.billId, sessionId: session.current, lines: r.lines };
    seq.current = r.lines.length + 1;
    setLines(r.lines); // eslint-disable-line react-hooks/set-state-in-effect -- one-time restore from this tab's storage
    setResumed(true);
    for (const l of r.lines) if (l.lookup.k === "pending" && !isBillLine(l)) queue.current.push({ billId: r.billId, sessionId: session.current, barcode: l.barcode });
    pump();
    void identify(r.lines.filter((l) => isBillLine(l) && l.lookup.k === "pending"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    cache.current = createItemCache(idbItemBackend());
    void cache.current.load();
  }, []);
  // Keyboard-wedge scanner: a fast burst of digits + Enter anywhere on the bill step (not while typing in a field).
  useEffect(() => {
    if (step !== "bill") return;
    let w = wedgeStart();
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      const r = wedgeKey(w, e.key, e.timeStamp);
      w = r.state;
      if (r.code) {
        e.preventDefault();
        addRef.current(r.code);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step]);
  useEffect(() => {
    try {
      if (lines.length) sessionStorage.setItem(STORE_KEY, serializeBill(billId.current, lines));
      else sessionStorage.removeItem(STORE_KEY);
    } catch {
      /* storage blocked: the bill lives for this page only */
    }
  }, [lines, STORE_KEY]);

  function add(raw: string) {
    const c = cleanBarcode(raw);
    if (!gtinValid(c)) return setErr(t("barcode.invalid"));
    setErr(null);
    setCode("");
    const isNew = !lines.some((l) => l.barcode === c);
    setLines((ls) => addLine(ls, c, master(), `l${++seq.current}`));
    if (isNew) {
      queue.current.push({ billId: billId.current, sessionId: session.current, barcode: c });
      pump();
    }
  }

  useEffect(() => {
    addRef.current = add;
  });
  const total = billTotal(lines);
  const cards = useMemo(() => lines.map((l) => itemCard(l)), [lines]);
  const glance = useMemo(() => atAGlance(lines), [lines]);
  const confirmedCount = lines.filter(isConfirmed).length;
  const [familyFor, setFamilyFor] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  /** Confirmed lines only, on this device (recents + star). */
  function saveProducts() {
    let n = 0;
    for (const l of lines) {
      if (!isConfirmed(l) || l.lookup.k !== "nutrition") continue;
      const p = l.lookup.product;
      const entry = l.lookup.ref ? { kind: "catalogue" as const, ref: l.lookup.ref } : { kind: "barcode" as const, ref: p.barcode ?? l.barcode };
      if (recordRecent({ ...entry, label: knownLabel(p) || l.manualName || entry.ref, checkedAt: p.retrievedAt ?? null, sample: l.lookup.source === "sample" }) && setSaved(keyOf(entry), true)) n++;
    }
    setSavedNote(t("retail.r.savedN", { n }));
  }

  function finish() {
    setStats((s) => ({
      ...s,
      bills: s.bills + 1,
      processed: s.processed + lines.length,
      identified: s.identified + lines.filter((l) => confirmedBy(l) !== null && l.lookup.k !== "pending" && l.lookup.k !== "match").length,
      missing: s.missing + lines.filter((l) => !isConfirmed(l)).length,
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
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-primary text-on-primary px-3 py-1 text-[13px] font-extrabold">
            <span aria-hidden="true" className="size-2 rounded-full bg-green-400" />
            {t("retail.badge")}
          </span>
        </div>
        <p role="note" className="border-t border-line bg-accent-wash px-4 py-1.5 text-center text-[13px] font-bold text-on-warning-container">
          {t("retail.disclosure")}
          {sample && ` · ${t("app.sampleBadge")}`}
        </p>
      </header>

      <main className="page-in mx-auto w-full max-w-3xl px-4 pb-[calc(var(--nav-h)+7rem)] pt-4">
        {/* Partner dashboard strip (this session only, no customer data) */}
        <section aria-label={t("retail.dashboard")} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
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
            {sample && `${STORE.name}, ${STORE.city} · `}
            {t("retail.dashboardNote")}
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
            <p role="status" className="mt-1 inline-flex items-center gap-1.5 text-[13px] font-bold text-ink-2">
              <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-green-500" />
              {t("retail.ready")}
            </p>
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
            {sample && (
              <div className="mt-2 flex flex-wrap gap-1.5" aria-label={t("retail.quickAdd")}>
                {ITEM_MASTER.map((m) => (
                  <button key={m.barcode} type="button" onClick={() => add(m.barcode)} className="pressable min-h-10 rounded-full border border-line-strong bg-surface px-3 text-[13px] font-bold">
                    + {m.name}
                  </button>
                ))}
              </div>
            )}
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
                        {l.bill && (l.bill.packText || l.bill.soldWeight) && <span className="text-ink-2">{purchaseText(purchase(l))}</span>}
                      </div>
                      {l.bill?.suggestedName && confirmedBy(l) === null && <p className="mt-1 text-[13px] text-ink-2">{t("retail.r.ourReading", { name: l.bill.suggestedName })}</p>}
                      {l.lookup.k === "match" && (
                        <MatchPanel
                          lookup={l.lookup}
                          name={l.manualName ?? ""}
                          onYes={(c) => confirmCandidate(l, c)}
                          onNo={() => setLines((ls) => setLineLookup(ls, l.id, { k: "match", status: "unidentified", candidates: [] }))}
                        />
                      )}
                      {l.lookup.k === "identified_no_record" && <p className="mt-1 text-[13px] font-bold text-ink-2">{t("retail.r.noRecord")}</p>}
                      {!l.item && l.manualName && (l.lookup.k === "unidentified" || l.lookup.k === "no_nutrition" || l.lookup.k === "failed" || l.lookup.k === "identified_no_record" || (l.lookup.k === "match" && l.lookup.status === "unidentified")) && (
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
                      {l.lookup.k === "match" && l.lookup.status === "unidentified" && <UnidentifiedActions name={l.manualName ?? ""} onLoose={() => setLines((ls) => setLineLookup(ls, l.id, { k: "loose" }))} />}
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
                              const name = l.manualName ?? (l.lookup.k === "nutrition" ? knownLabel(l.lookup.product) : "");
                              if (!isBillLine(l) && name) void cache.current.remember({ barcode: l.barcode, name: name.slice(0, 60), category: l.item?.category ?? "Store item", pricePaise: paise });
                            }}
                          />
                        </label>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <div className="num text-lg font-extrabold">{p ? rupees(p.paise * l.qty) : t("retail.priceUnavailable")}</div>
                      {p?.origin === "manual" && <div className="text-[11px] text-ink-3">{t("retail.enteredManually")}</div>}
                      <div className="flex items-center gap-1">
                        <button type="button" aria-label={t("product.less")} disabled={l.qty <= 1} onClick={() => setLines((ls) => setQty(ls, l.id, l.qty - 1))} className="pressable grid size-11 place-items-center rounded-full border border-line-strong disabled:opacity-40">
                          <IconMinus size={14} />
                        </button>
                        <span className="num w-6 text-center font-bold">{l.qty}</span>
                        <button type="button" aria-label={t("product.more")} disabled={l.qty >= 99} onClick={() => setLines((ls) => setQty(ls, l.id, l.qty + 1))} className="pressable grid size-11 place-items-center rounded-full border border-line-strong disabled:opacity-40">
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
            {sample && <p className="mt-2 text-[12px] text-ink-3">{t("retail.pricesSimulated")}</p>}
            <div className="sticky bottom-[calc(var(--nav-h)+0.5rem)] z-20 mt-4 flex flex-col gap-2 rounded-2xl border border-line bg-bg/80 px-4 py-3 shadow-lg backdrop-blur-md">
              <div className="flex items-end justify-between gap-3">
                <span className="num text-[12px] text-ink-3">
                  {t("retail.items")} {lines.length} · {t("retail.total")}
                  {total.partial && <span className="ml-1 text-ink-2">({t("retail.partial", { n: total.unpriced })})</span>}
                </span>
                <span className="num text-2xl font-extrabold">{rupees(total.paise)}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" disabled={lines.length === 0} onClick={finish}>
                  {t("retail.finish")}
                </Button>
                <Button
                  disabled={lines.length === 0}
                  onClick={() => {
                    finish();
                    setQrOpen(true);
                  }}
                >
                  {t("retail.showQr")}
                </Button>
              </div>
            </div>
          </section>
        )}

        {step !== "bill" && (
          <section className="mt-5">
            <h1 className="text-3xl font-semibold">{t("retail.summaryTitle")}</h1>
            <p className="mt-1 text-lg">
              {t("retail.summaryCounts", { total: lines.length, ok: confirmedCount, check: lines.length - confirmedCount })}
            </p>
            <p className="mt-1 text-[14px] text-ink-2">{t("retail.summaryNote")}</p>
            {glance.length > 0 && (
              <section aria-labelledby="glance-h" className="mt-3 rounded-2xl border border-line bg-surface p-3">
                <h2 id="glance-h" className="font-extrabold">
                  {t("retail.r.glanceTitle")}
                </h2>
                <ul className="mt-1 space-y-1 text-[14px]">
                  {glance.map((g) => (
                    <li key={`${g.nutrientId}-${g.basis}`}>{glanceText(g)}</li>
                  ))}
                </ul>
              </section>
            )}
            <ul className="mt-3 space-y-2">
              {cards.map((card, i) => {
                const l = lines[i];
                const lk = l.lookup;
                return (
                  <li key={l.id} className="rise rounded-[20px] border border-line bg-surface p-3" style={{ animationDelay: `${i * 70}ms` }}>
                    <div className="flex flex-col items-start gap-1 sm:flex-row sm:justify-between sm:gap-2">
                      <div className="font-extrabold">
                        {card.name}
                        <span className="font-normal text-ink-2"> · {card.purchase}</span>
                      </div>
                      <StatusChip lookup={lk} />
                    </div>
                    {lk.k === "nutrition" && card.confirmedBy ? (
                      <>
                        <p className="mt-1 text-[12px] text-ink-2">
                          {t(card.confirmedBy === "user" ? "retail.r.matchedByYou" : "retail.r.matchedByBarcode")} · {t(VALUES_KEY[lk.source])}
                        </p>
                        {checkSanity(lk.nutrients, lk.ingredients ?? null).state === "suspicious" && <p className="mt-1 text-[13px] font-bold text-danger">{t("retail.suspicious")}</p>}
                        <div className="mt-2 grid grid-cols-5 gap-1 text-center">
                          {card.per100.map((r) => (
                            <div key={r.nutrientId} className="rounded-lg bg-muted px-1 py-1.5">
                              <div className="text-[10px] font-bold uppercase tracking-[0.04em] text-ink-3">{NUTRIENT_SHORT[r.nutrientId]}</div>
                              <div className="num text-[15px] font-extrabold">{r.display ?? "—"}</div>
                            </div>
                          ))}
                        </div>
                        <div className="mt-1 text-[12px] text-ink-3">{t("retail.per100", { unit: card.basisUnit ?? "g" })}</div>
                        {"blocked" in card.whole ? (
                          <p className="mt-1 text-[13px] text-ink-2">{t("retail.r.cantWhole", { reason: t(`reason.${card.whole.blocked}`) })}</p>
                        ) : (
                          <p className="mt-1 text-[13px]">
                            <span className="font-bold">{t("retail.r.wholeTitle")}:</span>{" "}
                            {card.whole
                              .filter((w) => w.display)
                              .map((w) => `${NUTRIENT_SHORT[w.nutrientId]} ${w.display}`)
                              .join(" · ")}
                          </p>
                        )}
                        {card.per100.some((r) => !r.display) && (
                          <p className="mt-1 text-[12px] text-ink-3">
                            {t("retail.r.notOnRecord", { list: card.per100.filter((r) => !r.display).map((r) => NUTRIENT_SHORT[r.nutrientId]).join(", ") })}{" "}
                            <Link href="/scan" className="font-bold text-primary-ink underline">
                              {t("retail.r.photoLabel")}
                            </Link>
                          </p>
                        )}
                        <button type="button" aria-expanded={familyFor === l.id} onClick={() => setFamilyFor(familyFor === l.id ? null : l.id)} className="pressable mt-2 min-h-11 font-bold text-primary-ink underline">
                          {t(familyFor === l.id ? "retail.r.hideFamily" : "retail.r.checkFamily")}
                        </button>
                        {familyFor === l.id && (
                          <WhoIsThisFor records={lk.nutrients} productLabel={card.name} productRef={lk.ref ? `cat:${lk.ref}` : (lk.product.barcode ?? l.barcode)} sourceLabel={t(SRC_KEY[lk.source])} sample={card.source === "sample"} />
                        )}
                      </>
                    ) : (
                      <p className="mt-1 text-[14px] text-ink-2">
                        {t(lk.k === "loose" ? "retail.r.looseNote" : lk.k === "identified_no_record" ? "retail.r.noRecord" : lk.k === "match" && lk.status === "not_food" ? "retail.r.notFood" : lk.k === "match" ? "retail.r.notConfirmed" : "retail.unavailableLine")}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
            {confirmedCount > 0 && (
              <div className="mt-3">
                <Button variant="secondary" onClick={saveProducts}>
                  {t("retail.r.save")}
                </Button>
                {savedNote && (
                  <p role="status" className="mt-1 text-[13px]">
                    {savedNote}
                  </p>
                )}
              </div>
            )}

            <BillInsights lines={lines} sample={sample} store={store} />
            <div className="mx-auto mt-4 max-w-sm rounded-3xl bg-white p-6 text-center shadow-lg">
              <BillQr lines={lines} sample={sample} store={store} />
            </div>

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
                store={store}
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
      {qrOpen && (
        <Sheet title={t("retail.showQr")} onClose={() => setQrOpen(false)}>
          <div className="mx-auto max-w-sm rounded-3xl bg-white p-6 text-center shadow-lg">
            <BillQr lines={lines} sample={sample} store={store} />
          </div>
        </Sheet>
      )}
    </div>
  );
}

function StatusChip({ lookup }: { lookup: Lookup }) {
  const map: Record<Lookup["k"], { cls: string; key: string }> = {
    pending: { cls: "border-ink-3 text-ink-2 animate-pulse", key: "retail.status.pending" },
    nutrition: { cls: "border-primary bg-primary-wash text-on-success-container", key: "retail.status.nutrition" },
    no_nutrition: { cls: "border-danger bg-danger-wash text-danger", key: "retail.status.no_nutrition" },
    unidentified: { cls: "border-danger bg-danger-wash text-danger", key: "retail.status.unidentified" },
    failed: { cls: "border-primary bg-accent-wash text-ink", key: "retail.status.failed" },
    match: { cls: "border-primary bg-accent-wash text-ink", key: "retail.status.match" },
    identified_no_record: { cls: "border-danger bg-danger-wash text-danger", key: "retail.status.identified_no_record" },
    loose: { cls: "border-ink-3 text-ink-2", key: "retail.status.loose" },
  };
  const matchKey = lookup.k === "match" ? { pending_retry: "retail.status.pending", unidentified: "retail.status.unidentified", not_food: "retail.status.not_food", suggested: null, choose: null }[lookup.status] : null;
  const m = matchKey ? { ...map[lookup.k], key: matchKey } : map[lookup.k];
  const src = lookup.k === "nutrition" ? t(SRC_KEY[lookup.source]) : null;
  return (
    <span className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${m.cls}`}>
      {lookup.k === "nutrition" && <IconCheck size={11} />}
      {t(m.key)}
      {src && ` · ${src}`}
      {lookup.k === "failed" && ` · ${t(`retail.fail.${lookup.reason}`)}`}
    </span>
  );
}

function Consent({ store, lines, onOpened, onCancel, opened, onNewBill }: { store: string; lines: Line[]; onOpened: () => void; onCancel: () => void; opened: boolean; onNewBill: () => void }) {
  const [agree, setAgree] = useState(false);
  const [prices, setPrices] = useState(false);
  const [phone, setPhone] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [lang, setLang] = useState<Lang>(currentLang());
  // S1: the number exists only in this component's memory. Cleared on share, cancel and new bill (unmount), and when
  // the page is hidden for unload or the back-forward cache.
  useEffect(() => {
    const wipe = () => (setPhone(""), setConfirmed(false));
    window.addEventListener("pagehide", wipe);
    return () => window.removeEventListener("pagehide", wipe);
  }, []);
  const e164 = normalisePhone(phone);
  const appUrl = typeof window !== "undefined" ? publicOrigin() : "";
  const message = buildMessage(lines, { includePrices: prices, storeName: store, appUrl, lang });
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
      <p className="text-[12px] font-extrabold uppercase tracking-[0.08em] text-on-warning-container">{t("retail.customerReads")}</p>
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
      <fieldset className="mt-2">
        <legend className="text-[13px] font-bold uppercase tracking-[0.06em] text-ink-3">{t("retail.r.msgLang")}</legend>
        <div className="mt-1 flex gap-2">
          {(["en", "kn"] as const).map((x) => (
            <label key={x} className="flex min-h-11 items-center gap-2 font-bold">
              <input type="radio" name="msg-lang" className="size-5 accent-[var(--color-ink)]" checked={lang === x} onChange={() => setLang(x)} />
              {x === "en" ? "English" : "ಕನ್ನಡ"}
            </label>
          ))}
        </div>
      </fieldset>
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
          className={`pressable flex min-h-14 items-center justify-center gap-2 rounded-xl border px-4 text-lg font-extrabold ${agree && e164 && confirmed ? "border-primary bg-primary text-on-primary" : "cursor-not-allowed border-line bg-muted text-ink-3"}`}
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

/** Bill line → candidates. Nothing about a candidate is shown as fact or used until the user taps Yes. */
function UnidentifiedActions({ name, onLoose }: { name: string; onLoose: () => void }) {
  return (
    <div className="mt-1 flex flex-wrap gap-x-4 text-[13px]">
      <Link href={`/search?q=${encodeURIComponent(name)}`} className="inline-flex min-h-11 items-center font-bold text-primary-ink underline">
        {t("retail.r.search")}
      </Link>
      <button type="button" onClick={onLoose} className="min-h-11 font-bold text-primary-ink underline">
        {t("retail.r.loose")}
      </button>
    </div>
  );
}

function MatchPanel({ lookup, name, onYes, onNo }: { lookup: Extract<Lookup, { k: "match" }>; name: string; onYes: (c: MatchCandidate) => void; onNo: () => void }) {
  if (lookup.status === "pending_retry") return <p className="mt-1 text-[13px] text-ink-2">{t("retail.r.busy")}</p>;
  if (lookup.status === "not_food") return <p className="mt-1 text-[13px] text-ink-2">{t("retail.r.notFood")}</p>;
  if (lookup.status === "unidentified") return null; // explained by the barcode form below, then UnidentifiedActions
  const [first] = lookup.candidates;
  return (
    <div className="mt-1.5 rounded-xl border border-line bg-bg p-2 text-[14px]" role="group" aria-label={t("retail.r.matchFor", { name })}>
      {lookup.status === "suggested" && first ? (
        <>
          <p className="font-bold">{t("retail.r.isThis", { name: candidateLabel(first) })}</p>
          <div className="mt-1 flex gap-2">
            <button type="button" onClick={() => onYes(first)} className="pressable min-h-11 rounded-lg border border-primary bg-primary px-3 font-bold text-on-primary">
              {t("retail.r.yes")}
            </button>
            <button type="button" onClick={onNo} className="pressable min-h-11 rounded-lg border border-line-strong px-3 font-bold">
              {t("retail.r.notThis")}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="font-bold">{t("retail.r.whichOne")}</p>
          <div className="mt-1 flex flex-col gap-1.5">
            {lookup.candidates.map((c) => (
              <button key={c.catalogueId ?? c.barcode} type="button" onClick={() => onYes(c)} className="pressable min-h-11 rounded-lg border border-line-strong px-3 py-2 text-left font-bold">
                {candidateLabel(c)}
              </button>
            ))}
            <button type="button" onClick={onNo} className="pressable min-h-11 rounded-lg px-3 text-left font-bold text-ink-2 underline">
              {t("retail.r.noneOfThese")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
