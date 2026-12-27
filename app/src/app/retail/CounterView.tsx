"use client";
// The counter: scan on top, the bill below it (newest first), the total under the bill. The bill scrolls in its own
// space, so nothing ever covers a line. Everything about nutrition is behind "See summary".
import { useState } from "react";
import { BillQr } from "@/components/BillQr";
import { IconBarcode, IconBasket, IconClose, IconMinus, IconPlus } from "@/components/icons";
import { Button, Sheet } from "@/components/ui";
import { t } from "@/lib/i18n";
import { isLoose, payable, rupees, unitPrice, type Line } from "@/retail/basket";
import { purchase, purchaseText } from "@/retail/billView";
import { timeOf, type PaidBy } from "@/retail/bills";
import { ITEM_MASTER } from "@/retail/store";
import { lineName, type Counter } from "@/retail/useBill";
import { CounterCamera } from "./CounterCamera";
import { LooseSheet, soldText } from "./LooseSheet";
import { NewItemSheet, perText, PriceSheet } from "./PriceSheet";

type Open = { k: "price" | "loose-edit"; id: string } | { k: "loose" } | { k: "qr" } | null;
const signed = (paise: number) => `${paise < 0 ? "−" : "+"}${rupees(Math.abs(paise))}`;

export function CounterView({
  counter,
  sample,
  store,
  err,
  camera,
  setCamera,
  onScan,
  onPay,
  onSummary,
}: {
  counter: Counter;
  sample: boolean;
  store: string;
  err: boolean;
  camera: boolean;
  setCamera: (on: boolean) => void;
  onScan: (code: string) => boolean;
  onPay: (by: PaidBy) => void;
  onSummary: () => void;
}) {
  const [code, setCode] = useState("");
  const [open, setOpen] = useState<Open>(null);
  const { cur, asking, removed } = counter;
  const lines = cur.lines;
  const sums = payable(lines);
  const openLine = open && "id" in open ? lines.find((l) => l.id === open.id) : undefined;
  const close = () => setOpen(null);
  const editPrice = (l: Line) => {
    if (!l.item && !l.bill && !isLoose(l)) return counter.unskip(l.id); // a packet still unknown: name and price
    setOpen({ k: isLoose(l) ? "loose-edit" : "price", id: l.id });
  };
  const unpriced = lines.find((l) => !unitPrice(l));
  const last = lines.at(-1);

  return (
    <main className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col px-4">
      <div className="shrink-0 pt-3">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (onScan(code)) setCode("");
          }}
        >
          <label htmlFor="rb" className="sr-only">
            {t("retail.scanLabel")}
          </label>
          <input id="rb" inputMode="numeric" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d\s-]/g, ""))} placeholder={t("retail.scanLabel")} className="min-h-12 min-w-0 flex-1 rounded-xl border border-line-strong bg-surface px-3 text-base font-bold" />
          <Button type="submit" variant="secondary">
            {t("retail.add")}
          </Button>
        </form>
        {err && (
          <p role="alert" className="mt-1 text-[14px] font-bold text-danger">
            {t("barcode.invalid")}
          </p>
        )}
        {camera ? (
          <CounterCamera onCode={(c) => void onScan(c)} onClose={() => setCamera(false)} paused={!!asking || !!open} />
        ) : null}
        <div className="mt-2 flex gap-2">
          {!camera && (
            <Button className="flex-1 !px-2" aria-label={t("retail.scanWithCamera")} onClick={() => setCamera(true)}>
              <IconBarcode size={20} /> {t("tabs.scan")}
            </Button>
          )}
          <Button variant="secondary" className="flex-1 !px-2" onClick={() => setOpen({ k: "loose" })}>
            <IconBasket size={20} /> {t("retail.c.loose")}
          </Button>
        </div>
        {sample && (
          <div role="group" className="mt-2 flex gap-1.5 overflow-x-auto pb-1" aria-label={t("retail.quickAdd")}>
            {ITEM_MASTER.filter((m) => !m.per).map((m) => (
              <button key={m.barcode} type="button" onClick={() => onScan(m.barcode)} className="pressable min-h-11 shrink-0 rounded-full border border-line-strong bg-surface px-3 text-[13px] font-bold">
                + {m.name}
              </button>
            ))}
          </div>
        )}
        {counter.resumed && (
          <p role="status" className="mt-2 rounded-xl bg-info-wash px-3 py-1.5 text-[13px]">
            {t("retail.resumed")}
          </p>
        )}
        {cur.paidAt && (
          <p role="note" className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-accent-wash px-3 text-[13px] text-on-warning-container">
            {t("retail.c.editing", { time: timeOf(cur.paidAt) })}
            <button type="button" onClick={() => counter.discard(cur.id)} className="min-h-11 shrink-0 font-bold underline">
              {t("retail.c.dropEdit")}
            </button>
          </p>
        )}
        {removed && (
          <p role="status" className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 text-[14px]">
            <span className="min-w-0 truncate">{t("retail.removed", { name: lineName(removed.line) || removed.line.barcode })}</span>
            <button type="button" onClick={counter.undo} className="min-h-11 shrink-0 px-2 font-bold text-primary-ink underline">
              {t("retail.undo")}
            </button>
          </p>
        )}
        <p className="sr-only" role="status">
          {last && `${lineName(last) || last.barcode}, ${t("retail.r.units", { n: last.qty })}`}
        </p>
      </div>

      <ul aria-label={t("retail.c.bill")} data-bill className="mt-3 min-h-24 flex-1 divide-y divide-line overflow-y-auto rounded-2xl border border-line bg-surface-container-lowest">
        {lines.length === 0 && <li className="px-4 py-8 text-center text-ink-3">{t("retail.empty")}</li>}
        {[...lines].reverse().map((l) => (
          <Row key={l.id} line={l} onPrice={() => editPrice(l)} onQty={(q) => counter.qty(l.id, q)} onRemove={() => counter.remove(l)} />
        ))}
      </ul>

      <div data-total className="shrink-0 pb-[calc(0.75rem+var(--inset-b))] pt-2">
        <div className="flex items-end justify-between gap-3">
          <span className="num text-[13px] text-ink-2">
            {t("retail.items")} {lines.length}
            {sums.roundOffPaise !== 0 && (
              <>
                <br />
                {t("retail.c.roundOff")} {signed(sums.roundOffPaise)}
              </>
            )}
          </span>
          <span className="num text-3xl font-extrabold" data-payable>
            {rupees(sums.payablePaise)}
          </span>
        </div>
        <div className="mt-1 flex flex-wrap justify-between gap-x-3">
          <LinkButton onClick={onSummary}>{t("retail.c.summary")}</LinkButton>
          <LinkButton onClick={() => setOpen({ k: "qr" })} disabled={!lines.length}>
            {t("retail.c.qr")}
          </LinkButton>
          <LinkButton onClick={counter.hold} disabled={!lines.length}>
            {t("retail.c.hold")}
          </LinkButton>
        </div>
        {unpriced ? (
          <Button className="mt-1 w-full" onClick={() => editPrice(unpriced)}>
            {t("retail.c.needPrice", { n: sums.unpriced })}
          </Button>
        ) : (
          <div className="mt-1 grid grid-cols-2 gap-2">
            <Button disabled={!lines.length} onClick={() => onPay("cash")}>
              {t("retail.c.payCash")}
            </Button>
            <Button disabled={!lines.length} onClick={() => onPay("upi")}>
              {t("retail.c.payUpi")}
            </Button>
          </div>
        )}
      </div>

      {asking ? (
        <NewItemSheet key={asking.id} line={asking} onSave={(name, paise) => counter.teach(asking.id, name, paise)} onSkip={() => counter.skip(asking.id)} />
      ) : open?.k === "loose" ? (
        <LooseSheet counter={counter} canForget={!sample} onClose={close} />
      ) : open?.k === "loose-edit" && openLine ? (
        <LooseSheet key={openLine.id} counter={counter} line={openLine} canForget={false} onClose={close} />
      ) : open?.k === "price" && openLine ? (
        <PriceSheet
          key={openLine.id}
          line={openLine}
          onClose={close}
          onPrice={(paise, scope) => {
            counter.price(openLine.id, paise, scope);
            close();
          }}
        />
      ) : open?.k === "qr" ? (
        <Sheet title={t("retail.c.qr")} onClose={close}>
          <BillQr key={qrKey(lines)} lines={lines} sample={sample} store={store} />
        </Sheet>
      ) : null}
    </main>
  );
}

/** A QR belongs to exactly these items: when they change, it must be made again. */
export const qrKey = (lines: Line[]) => lines.map((l) => `${l.id}:${l.qty}:${l.lookup.k}:${l.bill?.soldWeight?.amount ?? ""}`).join("|");

function LinkButton(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...props} className="min-h-11 text-[14px] font-bold text-primary-ink underline disabled:text-ink-3 disabled:no-underline" />;
}

function Row({ line: l, onPrice, onQty, onRemove }: { line: Line; onPrice: () => void; onQty: (q: number) => void; onRemove: () => void }) {
  const p = unitPrice(l);
  const weighed = !!l.bill?.soldWeight;
  const name = lineName(l) || `${t("retail.unknownItem")} ${l.barcode}`;
  const each = l.item && (weighed || l.qty > 1 || l.item.per) ? `${rupees(weighed ? l.item.pricePaise : p!.paise)} ${perText(l.item.per)}` : null;
  const note = [weighed ? soldText(l) : l.bill?.packText ? purchaseText(purchase(l)) : null, each, l.bill && !isLoose(l) ? t("retail.fromBill") : null].filter(Boolean).join(" · ");
  const round = "pressable grid size-11 shrink-0 place-items-center rounded-full border border-line-strong disabled:opacity-40";
  const priceButton = (
    <button type="button" onClick={onPrice} aria-label={p ? t("retail.c.priceOf", { name, price: rupees(p.paise * l.qty) }) : t("retail.c.addPriceTo", { name })} className={`num min-h-10 shrink-0 px-1 text-lg font-extrabold underline decoration-dotted underline-offset-4 ${p ? "" : "text-danger"}`}>
      {p ? rupees(p.paise * l.qty) : t("retail.c.addPrice")}
    </button>
  );
  const removeButton = (
    <button type="button" aria-label={`${t("retail.remove")}: ${name}`} onClick={onRemove} className="pressable grid size-11 shrink-0 place-items-center rounded-lg text-ink-3">
      <IconClose size={14} />
    </button>
  );
  const title = <div className="line-clamp-2 break-words font-bold leading-tight">{name}</div>;
  const small = <div className="num min-w-0 flex-1 text-[12px] leading-tight text-ink-2">{note}</div>;
  if (weighed)
    return (
      <li className="flex items-center gap-1 py-1 pl-3 pr-1">
        <div className="min-w-0 flex-1">
          {title}
          {small}
        </div>
        {priceButton}
        {removeButton}
      </li>
    );
  return (
    <li className="py-1 pl-3 pr-1">
      <div className="flex items-center justify-between gap-2 pr-11">
        <div className="min-w-0">{title}</div>
        {priceButton}
      </div>
      <div className="flex items-center gap-1">
        {small}
        <button type="button" aria-label={`${t("product.less")}: ${name}`} disabled={l.qty <= 1} onClick={() => onQty(l.qty - 1)} className={round}>
          <IconMinus size={14} />
        </button>
        <span className="num w-7 text-center font-bold">{l.qty}</span>
        <button type="button" aria-label={`${t("product.more")}: ${name}`} disabled={l.qty >= 99} onClick={() => onQty(l.qty + 1)} className={round}>
          <IconPlus size={14} />
        </button>
        {removeButton}
      </div>
    </li>
  );
}
