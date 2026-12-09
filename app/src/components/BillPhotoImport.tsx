"use client";
// "Add from a bill photo" for the store counter: photo → AI transcription (server) → the operator checks and edits
// every line → lines join the bill. Arithmetic flags come from the server's deterministic check; nothing is added
// without the operator pressing Add. The photo is sent once to the bill reader (Google's Gemini service) and RAHASYA
// does not keep it. The reader's suggested name is shown as "Our reading", never as a product fact.
import { decimalInput, nameInput } from "@/lib/inputRules";
import { apiUrl } from "@/lib/apiUrl";
import { bearer } from "@/lib/browser";
import { useRef, useState } from "react";
import { Button } from "./ui";
import { IconCamera, IconClose } from "./icons";
import { t } from "@/lib/i18n";
import { parseRupees, rupees } from "@/retail/basket";
import { cleanItemName, type BillExtraction } from "@/retail/billExtraction";
import type { BillInfo } from "@/retail/basket";
import { purchase, purchaseText } from "@/retail/billView";

type Row = { name: string; qty: string; price: string; flag: boolean; bill: BillInfo };
type State = { k: "idle" } | { k: "reading" } | { k: "review"; rows: Row[]; ex: BillExtraction } | { k: "error"; message: string };
export type ConfirmedItem = { name: string; qty: number; pricePaise: number | null } & BillInfo;

/** "2 × 100 g pack (200 g bought)" / "500 g bought" for a review row (display only). */
const rowPurchase = (r: Row) => {
  const qty = Number(r.qty);
  if (!r.bill.soldWeight && !r.bill.packText) return null;
  return purchaseText(purchase({ id: "", barcode: "bill-0", qty: Number.isInteger(qty) && qty >= 1 ? qty : 1, item: null, manualPricePaise: null, lookup: { k: "pending" }, bill: r.bill }));
};

const toRupees = (p: number | null) => (p === null ? "" : (p / 100).toFixed(2));

export function BillPhotoImport({ onAdd }: { onAdd: (items: ConfirmedItem[]) => void }) {
  const [s, setS] = useState<State>({ k: "idle" });
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function read(file: File) {
    setS({ k: "reading" });
    setErr(null);
    try {
      const fd = new FormData();
      fd.append("image", file);
      const res = await fetch(apiUrl("/api/ai/bill-extract"), { method: "POST", body: fd, headers: await bearer() });
      const body = (await res.json().catch(() => null)) as (BillExtraction & { error?: { code: string } }) | null;
      if (!res.ok || !body || !Array.isArray(body.items)) {
        const code = body?.error?.code;
        return setS({ k: "error", message: code === "not_configured" ? "retail.billNotConfigured" : code === "rate_limited" ? "lookup.rateLimited" : code === "unauthenticated" ? "retail.billSignIn" : code === "quota_exhausted" ? "retail.billQuota" : code === "too_large" || code === "bad_type" || code === "bad_dimensions" || code === "unreadable_header" ? "retail.billBadImage" : "retail.billError" });
      }
      if (!body.items.length) return setS({ k: "error", message: "retail.billNone" });
      setS({ k: "review", ex: body, rows: body.items.map((i) => ({ name: i.name, qty: String(i.qty), price: toRupees(i.unitPricePaise), flag: i.check === "mismatch", bill: { suggestedName: i.suggestedName ?? null, packText: i.packText ?? null, soldWeight: i.soldWeight ?? null, isFood: i.isFood ?? null } })) });
    } catch {
      setS({ k: "error", message: "app.offline" });
    }
  }

  function confirm(rows: Row[]) {
    const items: ConfirmedItem[] = [];
    for (const r of rows) {
      const name = cleanItemName(r.name);
      const qty = Number(r.qty);
      const pricePaise = r.price.trim() ? parseRupees(r.price) : null;
      if (!name || !Number.isInteger(qty) || qty < 1 || qty > 99 || (r.bill.soldWeight && qty !== 1) || (r.price.trim() && pricePaise === null)) return setErr(t("retail.billFix"));
      items.push({ name, qty, pricePaise, ...r.bill });
    }
    onAdd(items);
    setS({ k: "idle" });
  }

  const file = (
    <input
      ref={input}
      type="file"
      accept="image/jpeg,image/png,image/webp"
      className="sr-only"
      tabIndex={-1}
      aria-label={t("retail.billPhotoFile")}
      onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (f) read(f);
      }}
    />
  );

  if (s.k !== "review")
    return (
      <div className="mt-3">
        {file}
        <Button variant="secondary" disabled={s.k === "reading"} onClick={() => input.current?.click()}>
          <IconCamera size={20} /> {s.k === "reading" ? t("retail.billReading") : t("retail.billPhoto")}
        </Button>
        {s.k === "error" && (
          <p role="alert" className="mt-1 font-bold text-danger">
            {t(s.message)}
          </p>
        )}
      </div>
    );

  const rows = s.rows;
  const set = (i: number, patch: Partial<Row>) => setS({ ...s, rows: rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const sum = rows.reduce((acc, r) => {
    const p = parseRupees(r.price);
    return p === null || !Number.isInteger(Number(r.qty)) ? acc : acc + p * Number(r.qty);
  }, 0);
  const total = s.ex.totalPaise;
  return (
    <section aria-labelledby="bill-review-h" className="rise mt-4 rounded-2xl border border-line bg-surface p-4">
      <h2 id="bill-review-h" className="text-xl font-semibold">
        {t("retail.billReview")}
      </h2>
      <p className="mt-1 text-[14px] text-ink-2">{t("retail.billReviewNote")}</p>
      <ul className="mt-3 space-y-3">
        {rows.map((r, i) => (
          <li key={i} className="rounded-xl border border-line p-2">
            <div className="flex items-center gap-2">
              <label className="min-w-0 flex-1 text-[12px] font-bold text-ink-3">
                {t("retail.billName")}
                <input value={r.name} maxLength={60} onChange={(e) => set(i, { name: nameInput(e.target.value, 60) })} className="mt-0.5 block w-full rounded-lg border border-line-strong bg-bg px-2 py-1.5 text-[15px] font-bold text-ink" />
              </label>
              <button type="button" aria-label={t("retail.billRemoveLine", { name: r.name })} onClick={() => setS({ ...s, rows: rows.filter((_, j) => j !== i) })} className="pressable mt-4 grid size-9 shrink-0 place-items-center rounded-lg text-ink-3">
                <IconClose size={14} />
              </button>
            </div>
            <div className="mt-2 flex gap-2">
              <label className="w-20 text-[12px] font-bold text-ink-3">
                {t("retail.billQty")}
                <input inputMode="numeric" value={r.qty} readOnly={Boolean(r.bill.soldWeight)} onChange={(e) => set(i, { qty: e.target.value.replace(/[^\d]/g, "").slice(0, 2), flag: false })} className="mt-0.5 block w-full rounded-lg border border-line-strong bg-bg px-2 py-1.5 text-ink" />
              </label>
              <label className="w-28 text-[12px] font-bold text-ink-3">
                {t("retail.billPrice")}
                <input inputMode="decimal" value={r.price} onChange={(e) => set(i, { price: decimalInput(e.target.value, 6, 2), flag: false })} className="mt-0.5 block w-full rounded-lg border border-line-strong bg-bg px-2 py-1.5 text-ink" />
              </label>
            </div>
            {(r.bill.suggestedName || rowPurchase(r)) && (
              <p className="mt-1 text-[13px] text-ink-2">
                {[r.bill.suggestedName && t("retail.r.ourReading", { name: r.bill.suggestedName }), rowPurchase(r)].filter(Boolean).join(" · ")}
              </p>
            )}
            {r.flag && <p className="mt-1 text-[13px] font-bold text-danger">{t("retail.billMismatch")}</p>}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[14px]">
        {total === null
          ? t("retail.billSum", { sum: rupees(sum) })
          : sum === total
            ? t("retail.billTotalOk", { total: rupees(total) })
            : t("retail.billTotalMismatch", { sum: rupees(sum), total: rupees(total) })}
      </p>
      {err && (
        <p role="alert" className="mt-1 font-bold text-danger">
          {err}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button disabled={!rows.length} onClick={() => confirm(rows)}>
          {t("retail.billAdd", { n: rows.length })}
        </Button>
        <Button variant="ghost" onClick={() => setS({ k: "idle" })}>
          {t("retail.billCancel")}
        </Button>
      </div>
    </section>
  );
}
