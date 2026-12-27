"use client";
// The counter's state and actions: the bill being made, held bills, paid bills and the shop's price list, all kept on
// this device. Nutrition lookups run behind it (2 at a time) and never hold up a sale. Screens only draw what is here.
import { useEffect, useMemo, useRef, useState } from "react";
import type { ConfirmedItem } from "@/components/BillPhotoImport";
import { apiUrl } from "@/lib/apiUrl";
import { bearer } from "@/lib/browser";
import { knownLabel } from "@/lib/productName";
import { catalogueToCurrent, cleanBarcode, gtinValid } from "@/lib/productView";
import {
  addBillLines,
  addLine,
  applyLookup,
  confirmedBy,
  isBillLine,
  isLoose,
  linkBarcode,
  looseLine,
  removeLine,
  repriceLine,
  runQueue,
  setLineLookup,
  setManualName,
  setManualPrice,
  setQty,
  unitPrice,
  type Line,
  type Lookup,
  type LookupTicket,
  type Per,
  type Sale,
  type StoreItem,
  type StoreStats,
} from "./basket";
import { candidateLabel, identifyBill, type IdentifyResult, type MatchCandidate } from "./billIdentify";
import { isConfirmed } from "./billView";
import { cancelBill, expiredIds, idbBillBackend, newBill, payBill, reopenBill, type BillBackend, type OpenBill, type PaidBill, type PaidBy } from "./bills";
import { dbName } from "./db";
import { createItemCache, idbItemBackend } from "./itemCache";
import { liveRetailLookup, lookupOf } from "./liveLookup";
import { ITEM_MASTER } from "./store";

const freshId = (prefix: string) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const NAME_MAX = 60;
const isPacket = (l: Line) => !isBillLine(l) && !isLoose(l);

/** The packet's name as far as anyone has said it: the shop, or the record. "" when nobody has. */
export const lineName = (l: Line): string => {
  const p = l.lookup.k === "nutrition" || l.lookup.k === "no_nutrition" ? l.lookup.product : null;
  return l.item?.name ?? (l.manualName || (p ? knownLabel(p) : ""));
};
/** A packet the shop has not sold before: it needs a price, and a name if the lookup found none. */
const isNew = (l: Line) => isPacket(l) && !l.item && !l.bill && (unitPrice(l) === null || (!lineName(l) && l.lookup.k !== "pending"));

interface State {
  ready: boolean;
  /** Something could not be saved on this device: said on screen until a save works again. */
  saveFailed: boolean;
  resumed: boolean;
  cur: OpenBill;
  held: OpenBill[];
  paid: PaidBill[];
  /** The bill just paid, with its lookups still filling in, for the Done screen and the customer's QR. */
  last: { bill: PaidBill; lines: Line[] } | null;
  loose: StoreItem[];
  skipped: string[];
  removed: { line: Line; index: number } | null;
  stats: StoreStats;
}
const START: State = {
  ready: false,
  saveFailed: false,
  resumed: false,
  cur: { id: "", startedAt: "", held: false, lines: [] },
  held: [],
  paid: [],
  last: null,
  loose: [],
  skipped: [],
  removed: null,
  stats: { bills: 0, processed: 0, identified: 0, missing: 0, summaries: 0, consents: 0 },
};

export type AddResult = "ok" | "needs_price" | "invalid";

export function useBill(sample: boolean) {
  const [state, setState] = useState<State>(START);
  /** The same state for callbacks: two scans between two renders must both count. */
  const now = useRef(state);
  const cache = useRef(createItemCache(null));
  const store = useRef<BillBackend | null>(null);
  const writes = useRef<Promise<void>>(Promise.resolve());
  const loaded = useRef(false);
  const early = useRef<string[]>([]);
  const session = useRef("");
  const queue = useRef<LookupTicket[]>([]);
  const running = useRef(false);
  /** The candidate the user confirmed, per line (named if the record then turns out to have no nutrition). */
  const chosen = useRef<Record<string, string>>({});

  const actions = useMemo(() => {
    const patch = (p: Partial<State>) => {
      now.current = { ...now.current, ...p };
      setState(now.current);
    };
    /** One write after another, in order. A failure is shown, and the bill stays usable in memory. */
    const write = (job: (b: BillBackend) => Promise<void>) => {
      const b = store.current;
      if (!b) return;
      writes.current = writes.current.then(() => job(b)).then(
        () => void (now.current.saveFailed && patch({ saveFailed: false })),
        () => patch({ saveFailed: true }),
      );
    };
    const saveOpen = (b: OpenBill) => write((s) => (b.lines.length ? s.putOpen(b) : s.delOpen(b.id)));
    const commit = (fn: (ls: Line[]) => Line[], more: Partial<State> = {}) => {
      const cur = { ...now.current.cur, lines: fn(now.current.cur.lines) };
      patch({ cur, ...more });
      saveOpen(cur);
    };
    const master = () => [...cache.current.all(), ...(sample ? ITEM_MASTER : [])]; // the shop's own price first
    const loose = () => {
      const seen = new Set<string>();
      return master()
        .filter((i) => i.per && !seen.has(i.barcode) && seen.add(i.barcode))
        .sort((a, b) => a.name.localeCompare(b.name));
    };
    const remember = async (item: StoreItem) => {
      const saving = cache.current.remember(item);
      if (item.per) patch({ loose: loose() });
      if (!(await saving).ok) patch({ saveFailed: true });
    };

    // ---- nutrition lookups ----
    async function resolve(barcode: string): Promise<Lookup> {
      if (!sample) return liveRetailLookup(barcode);
      const { sampleRetailLookup } = await import("@/fixtures/sampleRetail");
      await new Promise((r) => setTimeout(r, 350)); // visible "pending" state even offline
      return sampleRetailLookup(barcode);
    }
    /** An answer lands on the bill it was asked for: the one being made, or the one just paid. Any other is dropped (S2). */
    function land(ticket: LookupTicket, lookup: Lookup) {
      const { cur, last } = now.current;
      if (ticket.billId === cur.id) {
        commit((lines) => applyLookup({ billId: cur.id, sessionId: session.current, lines }, ticket, lookup));
        for (const l of now.current.cur.lines) if (l.barcode === ticket.barcode) learn(l);
      }
      if (last && ticket.billId === last.bill.id) patch({ last: { ...last, lines: applyLookup({ billId: last.bill.id, sessionId: session.current, lines: last.lines }, ticket, lookup) } });
    }
    const wanted = (t: LookupTicket) => t.billId === now.current.cur.id || t.billId === now.current.last?.bill.id;
    function pump() {
      if (running.current) return;
      running.current = true;
      void runQueue(queue.current.splice(0), async (ticket) => {
        if (!wanted(ticket)) return;
        let lk = await resolve(ticket.barcode).catch((): Lookup => ({ k: "failed", reason: "unavailable" }));
        const line = now.current.cur.lines.find((x) => x.barcode === ticket.barcode);
        // The user said what it is, but discovery has no record: say exactly that, never "not found" for the product.
        if (line?.identityConfirmedBy === "user" && lk.k === "unidentified") lk = { k: "identified_no_record", label: chosen.current[line.id] ?? line.manualName ?? "" };
        land(ticket, lk);
      }).finally(() => {
        running.current = false;
        if (queue.current.length) pump();
      });
    }
    function ask(billId: string, lines: Line[]) {
      for (const l of lines) if (isPacket(l) && l.lookup.k === "pending") queue.current.push({ billId, sessionId: session.current, barcode: l.barcode });
      pump();
    }
    const unfail = (lines: Line[]) => lines.map((l): Line => (isPacket(l) && l.lookup.k === "failed" ? { ...l, lookup: { k: "pending" } } : l));

    /**
     * Bill-photo lines have no barcode: their names go to /api/retail/identify (sample mode: the same pure matcher on the
     * sample catalogue) and come back as CANDIDATES. Lines the server could not finish (busy) are retried, at most 3 times.
     */
    async function identify(targets: Line[], tries = 0) {
      const todo = targets.filter((l) => l.manualName);
      if (!todo.length) return;
      const bill = now.current.cur.id;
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
      if (bill !== now.current.cur.id) return; // another bill is open now
      const byId = new Map(todo.map((l, i) => [l.id, results[i]]));
      const waiting = (l: Line) => l.lookup.k === "pending" || (l.lookup.k === "match" && l.lookup.status === "pending_retry");
      commit((ls) =>
        ls.map((l) => {
          if (!byId.has(l.id) || !waiting(l)) return l;
          const r = byId.get(l.id);
          return { ...l, lookup: r ? { k: "match", status: r.status, candidates: r.candidates, tries } : { k: "failed", reason: failure ?? "unavailable" } };
        }),
      );
      const again = new Set(todo.filter((l) => byId.get(l.id)?.status === "pending_retry").map((l) => l.id));
      if (again.size && tries < 2) setTimeout(() => void identify(now.current.cur.lines.filter((l) => again.has(l.id) && waiting(l)), tries + 1), 20_000);
    }

    // ---- prices the shop teaches it ----
    /** Once a new packet has a price and a name, it is in the shop's list. */
    function learn(l: Line) {
      const price = unitPrice(l);
      const name = lineName(l).slice(0, NAME_MAX);
      if (!isPacket(l) || l.item || l.bill || !price || !name) return;
      always(l.barcode, { barcode: l.barcode, name, category: "Store item", pricePaise: price.paise });
    }
    /** From now on: the shop's list, and every line of this bill with the same item. */
    function always(barcode: string, item: StoreItem) {
      commit((ls) => ls.map((l) => (l.barcode !== barcode ? l : l.bill?.soldWeight ? (repriceLine({ ...l, item }, item.pricePaise) ?? l) : { ...l, item, manualPricePaise: null })));
      void remember(item);
    }

    /** Puts another bill on the counter. The one there now is held, never lost. */
    function open(next: OpenBill) {
      const { cur, held } = now.current;
      const parked = cur.lines.length ? [{ ...cur, held: true }] : [];
      parked.forEach(saveOpen);
      const bill = { ...next, held: false };
      patch({ cur: bill, held: [...parked, ...held.filter((h) => h.id !== next.id)], removed: null, resumed: false, skipped: [] });
      if (!bill.lines.length) return;
      saveOpen(bill);
      ask(bill.id, bill.lines);
      void identify(bill.lines.filter((l) => isBillLine(l) && l.lookup.k === "pending"));
    }

    const api = {
      add(raw: string): AddResult {
        const c = cleanBarcode(raw);
        if (!gtinValid(c)) return "invalid";
        if (!now.current.ready) {
          early.current.push(c); // scanned in the moment before the saved prices are read
          return "ok";
        }
        const known = now.current.cur.lines.some((l) => l.barcode === c);
        commit((ls) => addLine(ls, c, master(), freshId("l")), { resumed: false, removed: null });
        if (!known) ask(now.current.cur.id, now.current.cur.lines.filter((l) => l.barcode === c));
        return unitPrice(now.current.cur.lines.find((l) => l.barcode === c)!) ? "ok" : "needs_price";
      },
      addFromBill(items: ConfirmedItem[]) {
        const before = now.current.cur.lines.length;
        let n = Math.max(0, ...now.current.cur.lines.map((l) => Number(/^bill-(\d+)$/.exec(l.barcode)?.[1] ?? 0)));
        commit((ls) => addBillLines(ls, items, () => ++n).map((l, i) => (i < before ? l : { ...l, id: freshId("l") })));
        void identify(now.current.cur.lines.slice(before));
      },
      /** False when the weight or amount can't be sold (nothing, or too much). `id`: change that line instead. */
      sellLoose(item: StoreItem, sale: Sale, id?: string): boolean {
        const line = looseLine(id ?? freshId("l"), item, sale);
        if (!line) return false;
        commit((ls) => (id ? ls.map((l) => (l.id === id ? line : l)) : [...ls, line]), { resumed: false, removed: null });
        return true;
      },
      saveLoose(name: string, pricePaise: number, per: Per): StoreItem {
        const item: StoreItem = { barcode: freshId("loose-"), name: name.trim().slice(0, NAME_MAX), category: "Loose", pricePaise, per };
        void remember(item);
        return item;
      },
      repriceLoose: (item: StoreItem) => always(item.barcode, item),
      async forgetLoose(barcode: string) {
        const done = cache.current.forget(barcode);
        patch({ loose: loose() });
        if (!(await done).ok) patch({ saveFailed: true });
      },
      /** The first sale of a packet: price, and a name unless the lookup is still bringing one. */
      teach(id: string, name: string, paise: number) {
        commit((ls) => setManualPrice(name.trim() ? setManualName(ls, id, name.trim().slice(0, NAME_MAX)) : ls, id, paise)); // a record's name can be longer
        const l = now.current.cur.lines.find((x) => x.id === id);
        if (l) learn(l);
      },
      price(id: string, paise: number, scope: "bill" | "always") {
        const l = now.current.cur.lines.find((x) => x.id === id);
        if (!l) return;
        if (scope === "always" && l.item) return always(l.barcode, { ...l.item, pricePaise: paise });
        commit((ls) => (l.bill?.soldWeight && l.item ? ls.map((x) => (x.id === id ? (repriceLine(x, paise) ?? x) : x)) : setManualPrice(ls, id, paise)));
      },
      skip: (id: string) => patch({ skipped: [...now.current.skipped, id] }),
      unskip: (id: string) => patch({ skipped: now.current.skipped.filter((x) => x !== id) }),
      qty: (id: string, qty: number) => commit((ls) => setQty(ls, id, qty)),
      remove(l: Line) {
        commit((ls) => removeLine(ls, l.id), { removed: { line: l, index: now.current.cur.lines.indexOf(l) } });
      },
      undo() {
        const r = now.current.removed;
        if (!r) return;
        // A packet scanned again meanwhile already has its line; a loose item can be on the bill twice.
        commit((ls) => (isPacket(r.line) && ls.some((x) => x.barcode === r.line.barcode) ? ls : [...ls.slice(0, r.index), r.line, ...ls.slice(r.index)]), { removed: null });
      },

      // ---- bill-photo matches ----
      /** The user tapped Yes on a candidate: only now is it used. Identity is "user"; the values keep their own source. */
      confirmCandidate(l: Line, c: MatchCandidate) {
        const label = candidateLabel(c);
        chosen.current[l.id] = label;
        if (c.catalogue) {
          const found = lookupOf(catalogueToCurrent(c.catalogue), c.catalogue.isSample);
          commit((ls) => setLineLookup(ls, l.id, found.k === "nutrition" ? found : { k: "identified_no_record", label }, "user"));
        } else if (!c.barcode || !api.link(l, c.barcode, "user")) commit((ls) => setLineLookup(ls, l.id, { k: "identified_no_record", label }, "user"));
      },
      setLookup: (id: string, lookup: Lookup) => commit((ls) => setLineLookup(ls, id, lookup)),
      /** False when the digits are not a complete barcode. */
      link(l: Line, raw: string, by: "barcode" | "user" = "barcode"): boolean {
        const c = cleanBarcode(raw);
        if (!gtinValid(c)) return false;
        const known = now.current.cur.lines.some((x) => x.barcode === c);
        commit((ls) => linkBarcode(ls, l.id, c, master(), by));
        if (!known) ask(now.current.cur.id, now.current.cur.lines.filter((x) => x.barcode === c));
        return true;
      },

      // ---- the bill's life ----
      hold: () => open(newBill(freshId("b"))),
      resume(id: string) {
        const b = now.current.held.find((h) => h.id === id);
        if (b) open(b);
      },
      discard(id: string) {
        const { cur, held } = now.current;
        if (cur.id === id) patch({ cur: newBill(freshId("b")), removed: null, resumed: false });
        else patch({ held: held.filter((h) => h.id !== id) });
        write((s) => s.delOpen(id));
      },
      pay(by: PaidBy): boolean {
        const { cur, paid, stats } = now.current;
        const bill = payBill(cur, by);
        if (!bill) return false;
        const lines = unfail(cur.lines); // nutrition that could not be fetched during the sale is asked for again
        const first = !cur.paidAt;
        patch({
          paid: [bill, ...paid.filter((p) => p.id !== bill.id)],
          last: { bill, lines },
          cur: newBill(freshId("b")),
          removed: null,
          resumed: false,
          skipped: [],
          ...(first
            ? {
                stats: {
                  ...stats,
                  bills: stats.bills + 1,
                  processed: stats.processed + lines.length,
                  identified: stats.identified + lines.filter((l) => confirmedBy(l) !== null && l.lookup.k !== "pending" && l.lookup.k !== "match").length,
                  missing: stats.missing + lines.filter((l) => !isConfirmed(l)).length,
                },
              }
            : {}),
        });
        write((s) => s.pay(bill));
        ask(bill.id, lines);
        return true;
      },
      reopen(id: string) {
        const { cur, held, paid, last } = now.current;
        if (cur.id === id) return;
        const already = held.find((h) => h.id === id);
        const p = paid.find((x) => x.id === id);
        if (already) open(already);
        else if (p && !p.cancelledAt) open({ ...reopenBill(p), ...(last?.bill.id === id ? { lines: last.lines } : {}) });
      },
      /** A paid bill that should not count. Any copy of it being edited goes too: paying that would bring it back. */
      cancelPaid(id: string) {
        const { cur, held, paid, last } = now.current;
        const p = paid.find((x) => x.id === id);
        if (!p || p.cancelledAt) return;
        const bill = cancelBill(p);
        patch({
          paid: paid.map((x) => (x.id === id ? bill : x)),
          held: held.filter((h) => h.id !== id),
          ...(cur.id === id ? { cur: newBill(freshId("b")), removed: null, resumed: false, skipped: [] } : {}),
          ...(last?.bill.id === id ? { last: null } : {}),
        });
        write((s) => s.pay(bill)); // stores it and deletes the open copy together
      },
      /** The summary was opened: ask again for whatever failed. */
      openedSummary() {
        const { cur, stats } = now.current;
        patch({ stats: { ...stats, summaries: stats.summaries + 1 } });
        if (!cur.lines.some((l) => l.lookup.k === "failed")) return;
        const names = cur.lines.filter((l) => isBillLine(l) && l.lookup.k === "failed").map((l) => l.id);
        const failed = cur.lines.filter((l) => isPacket(l) && l.lookup.k === "failed").map((l) => l.id);
        commit((ls) => unfail(ls).map((l) => (names.includes(l.id) ? { ...l, lookup: { k: "pending" } } : l)));
        ask(cur.id, now.current.cur.lines.filter((l) => failed.includes(l.id)));
        void identify(now.current.cur.lines.filter((l) => names.includes(l.id)));
      },
      shared: () => patch({ stats: { ...now.current.stats, consents: now.current.stats.consents + 1 } }),
    };

    async function load() {
      const db = dbName(sample);
      session.current = freshId("s");
      cache.current = createItemCache(idbItemBackend(db));
      store.current = idbBillBackend(db);
      const items = await cache.current.load();
      let failed = !items.ok || !store.current;
      let open: OpenBill[] = [];
      let paid: PaidBill[] = [];
      try {
        if (store.current) ({ open, paid } = await store.current.load());
      } catch {
        failed = true;
      }
      const old = expiredIds(paid);
      open.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
      paid = paid.filter((p) => !old.includes(p.id)).sort((a, b) => b.paidAt.localeCompare(a.paidAt));
      const mine = open.find((b) => !b.held);
      patch({ ready: true, saveFailed: failed, resumed: !!mine, cur: mine ?? newBill(freshId("b")), held: open.filter((b) => b !== mine).map((b) => ({ ...b, held: true })), paid, loose: loose() });
      if (old.length) write((s) => s.delPaid(old));
      if (mine) {
        ask(mine.id, mine.lines);
        void identify(mine.lines.filter((l) => isBillLine(l) && l.lookup.k === "pending"));
      }
      early.current.splice(0).forEach((c) => api.add(c));
    }
    return { ...api, load };
  }, [sample]);

  // Once: Next keeps a page alive when the user leaves it and runs effects again on return; the bill in memory is newer.
  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    void actions.load();
  }, [actions]);

  const asking = state.ready ? (state.cur.lines.find((l) => isNew(l) && !state.skipped.includes(l.id)) ?? null) : null;
  return { ...state, ...actions, asking };
}
export type Counter = ReturnType<typeof useBill>;
