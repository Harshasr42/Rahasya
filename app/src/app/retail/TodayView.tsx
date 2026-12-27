"use client";
// The day's bills and totals from this device. Today's bills can be opened again; earlier days are for reading only.
import { useState } from "react";
import { Button, ConfirmDialog, Expander, TextField } from "@/components/ui";
import { t } from "@/lib/i18n";
import { digitsInput } from "@/lib/inputRules";
import { saveFile } from "@/lib/saveFile";
import { rupees, statsCsv } from "@/retail/basket";
import { billsCsv, dayOf, dayTotals, timeOf, type PaidBill } from "@/retail/bills";
import type { Counter } from "@/retail/useBill";

const dayName = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", weekday: "short" });
const csvFile = (name: string, text: string) => void saveFile(name, new Blob([text], { type: "text/csv" }));

export function TodayView({ counter, fssai, onFssai, onReopen }: { counter: Counter; fssai: string; onFssai: (v: string) => boolean; onReopen: (id: string) => void }) {
  const today = dayOf();
  const [picked, setPicked] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<PaidBill | null>(null);
  const day = picked ?? today;
  const days = [...new Set([today, ...counter.paid.map((b) => b.day)])].sort().reverse();
  const bills = counter.paid.filter((b) => b.day === day);
  const sum = dayTotals(counter.paid, day);
  const s = counter.stats;
  return (
    <section>
      <div className="flex items-end justify-between gap-3">
        <h2 className="text-2xl font-semibold">{day === today ? t("retail.c.today") : dayName(day)}</h2>
        {days.length > 1 && (
          <label className="text-[13px] font-bold text-ink-2">
            {t("retail.c.day")}
            <select value={day} onChange={(e) => setPicked(e.target.value)} className="ml-2 min-h-11 rounded-xl border border-line-strong bg-surface px-2 text-[15px] text-ink">
              {days.map((d) => (
                <option key={d} value={d}>
                  {d === today ? t("retail.c.today") : dayName(d)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2">
        {(
          [
            ["count", String(sum.count)],
            ["sum", rupees(sum.totalPaise)],
            ["cash", rupees(sum.cashPaise)],
            ["upi", rupees(sum.upiPaise)],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="rounded-xl border border-line bg-surface-container-lowest px-3 py-2">
            <dt className="text-[13px] font-bold text-ink-2">{t(`retail.c.tot.${k}`)}</dt>
            <dd data-tot={k} className="num break-all text-xl font-extrabold">
              {v}
            </dd>
          </div>
        ))}
      </dl>
      <ul aria-label={t("retail.c.bills")} className="mt-3 divide-y divide-line rounded-2xl border border-line bg-surface-container-lowest">
        {bills.length === 0 && <li className="px-4 py-6 text-center text-ink-3">{t("retail.c.noBills")}</li>}
        {bills.map((b) => (
          <li key={b.id} className="flex items-center justify-between gap-2 px-3 py-1.5">
            <span className="num min-w-0">
              <span className={b.cancelledAt ? "text-ink-2 line-through" : "font-bold"}>{rupees(b.payablePaise)}</span> · {b.cancelledAt ? <b>{t("retail.c.cancelled")}</b> : t(`retail.c.by.${b.paidBy}`)}
              <span className="block text-[13px] text-ink-2">{t("retail.c.billLine", { n: b.lines.length, time: timeOf(b.paidAt) })}</span>
            </span>
            {day === today && !b.cancelledAt && (
              <span className="flex shrink-0">
              <button type="button" aria-label={t("retail.c.cancelOne", { time: timeOf(b.paidAt), price: rupees(b.payablePaise) })} onClick={() => setCancelling(b)} className="min-h-11 px-2 font-bold text-danger underline">
                {t("retail.c.cancel")}
              </button>
              <button type="button" aria-label={t("retail.c.reopenOne", { time: timeOf(b.paidAt), price: rupees(b.payablePaise) })} onClick={() => onReopen(b.id)} className="min-h-11 shrink-0 px-2 font-bold text-primary-ink underline">
                {t("retail.c.reopen")}
              </button>
              </span>
            )}
          </li>
        ))}
      </ul>
      <Button variant="secondary" className="mt-3 w-full" disabled={!bills.length} onClick={() => csvFile(`rahasya-bills-${day}.csv`, billsCsv(bills))}>
        {t("retail.c.csv")}
      </Button>
      <p className="mt-2 text-[13px] text-ink-2">{t("retail.c.kept")}</p>

      {cancelling && (
        <ConfirmDialog
          destructive
          title={t("retail.c.cancelTitle", { time: timeOf(cancelling.paidAt), price: rupees(cancelling.payablePaise) })}
          body={t("retail.c.cancelBody")}
          confirmLabel={t("retail.c.cancelYes")}
          cancelLabel={t("retail.c.cancelNo")}
          onCancel={() => setCancelling(null)}
          onConfirm={() => {
            counter.cancelPaid(cancelling.id);
            setCancelling(null);
          }}
        />
      )}
      <Expander className="mt-3" tone="panel" label={t("retail.c.counts")}>
        <dl className="grid grid-cols-2 gap-x-4">
          {(["bills", "processed", "identified", "missing", "summaries", "consents"] as const).map((k) => (
            <div key={k} className="flex justify-between gap-2">
              <dt>{t(`retail.stat.${k}`)}</dt>
              <dd className="num font-bold">{s[k]}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-[13px] text-ink-2">{t("retail.dashboardNote")}</p>
        <button type="button" onClick={() => csvFile(`rahasya-store-counts-${today}.csv`, statsCsv(s, today))} className="min-h-11 font-bold text-primary-ink underline">
          {t("retail.csv")}
        </button>
      </Expander>
      <Expander className="mt-2" tone="panel" label={t("retail.c.shop")}>
        <Fssai value={fssai} onSave={onFssai} />
      </Expander>
    </section>
  );
}

function Fssai({ value, onSave }: { value: string; onSave: (v: string) => boolean }) {
  const [v, setV] = useState(value);
  const [msg, setMsg] = useState<"bad" | "saved" | "failed" | null>(null);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setMsg(v && v.length !== 14 ? "bad" : onSave(v) ? "saved" : "failed");
      }}
    >
      <TextField label={t("retail.c.fssai")} hint={t("retail.c.fssaiHint")} inputMode="numeric" autoComplete="off" value={v} onChange={(e) => (setV(digitsInput(e.target.value, 14)), setMsg(null))} error={msg === "bad" ? t("retail.c.fssaiBad") : msg === "failed" ? t("retail.c.notSaved") : null} />
      <Button type="submit" variant="secondary" className="mt-2">
        {t("retail.c.save")}
      </Button>
      {msg === "saved" && (
        <p role="status" className="mt-1 text-[14px] font-bold">
          {t("retail.c.savedOk")}
        </p>
      )}
    </form>
  );
}
