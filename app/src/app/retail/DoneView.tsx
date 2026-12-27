"use client";
// After payment: the total, the customer's QR, and the next bill. Scanning the next item starts that bill by itself.
import { BillQr } from "@/components/BillQr";
import { IconCheck } from "@/components/icons";
import { Button } from "@/components/ui";
import { t } from "@/lib/i18n";
import { rupees, type Line } from "@/retail/basket";
import { timeOf, type PaidBill } from "@/retail/bills";
import { qrKey } from "./CounterView";

export function DoneView({ bill, lines, sample, store, fssai, onNew, onEdit, onSummary }: { bill: PaidBill; lines: Line[]; sample: boolean; store: string; fssai: string; onNew: () => void; onEdit: () => void; onSummary: () => void }) {
  return (
    <section>
      <div className="rounded-2xl border border-line bg-surface-container-lowest p-4 text-center">
        <h2 className="flex items-center justify-center gap-2 text-lg font-bold">
          <span className="grid size-8 place-items-center rounded-full bg-primary text-on-primary">
            <IconCheck size={18} />
          </span>
          {t(`retail.c.paid.${bill.paidBy}`)}
        </h2>
        <p className="num mt-1 text-4xl font-extrabold" data-payable>
          {rupees(bill.payablePaise)}
        </p>
        {bill.roundOffPaise !== 0 && (
          <p className="num text-[14px] text-ink-2">
            {t("retail.items")} {rupees(bill.totalPaise)} · {t("retail.c.roundOff")} {bill.roundOffPaise < 0 ? "−" : "+"}
            {rupees(Math.abs(bill.roundOffPaise))}
          </p>
        )}
        <p className="num mt-1 text-[14px] text-ink-2">
          {t("retail.c.billLine", { n: bill.lines.length, time: timeOf(bill.paidAt) })}
          {fssai && ` · FSSAI ${fssai}`}
        </p>
        <p className="mt-1 text-[13px] text-ink-2">{t("retail.c.notGst")}</p>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={onEdit}>
          {t("retail.c.edit")}
        </Button>
        <Button onClick={onNew}>{t("retail.newBill")}</Button>
      </div>
      <BillQr key={qrKey(lines)} lines={lines} sample={sample} store={store} />
      <button type="button" onClick={onSummary} className="mt-2 min-h-11 font-bold text-primary-ink underline">
        {t("retail.c.summary")}
      </button>
    </section>
  );
}
