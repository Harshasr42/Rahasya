"use client";
// Loose items: the shop's own grid → how much (quick weights, another weight, "₹20 worth", or a count) → on the bill.
import { useState } from "react";
import { IconPlus } from "@/components/icons";
import { Button, Sheet, TextField } from "@/components/ui";
import { t } from "@/lib/i18n";
import { decimalInput, digitsInput } from "@/lib/inputRules";
import { looseLine, parseRupees, parseWeight, PERS, rupees, type Line, type Per, type Sale, type StoreItem } from "@/retail/basket";
import { purchase, qtyText } from "@/retail/billView";
import type { Counter } from "@/retail/useBill";
import { perText, PriceForm } from "./PriceSheet";

/** "417 g" for a weighed line. */
export const soldText = (l: Line) => {
  const p = purchase(l);
  return p.kind === "weighed" ? qtyText(p.amount, p.unit) : "";
};

const QUICK = ["100", "250", "500", "1000"];

type Step = { k: "grid" } | { k: "new" } | { k: "sell"; item: StoreItem } | { k: "price"; item: StoreItem };

export function LooseSheet({ counter, line, canForget, onClose }: { counter: Counter; line?: Line; canForget: boolean; onClose: () => void }) {
  const [step, setStep] = useState<Step>(line?.item ? { k: "sell", item: line.item } : { k: "grid" });
  const sell = (item: StoreItem, sale: Sale) => {
    const ok = counter.sellLoose(item, sale, line?.id);
    if (ok) onClose();
    return ok;
  };
  const title = step.k === "grid" ? t("retail.c.loose") : step.k === "new" ? t("retail.c.looseNew") : step.item.name;
  return (
    <Sheet title={title} onClose={onClose}>
      {step.k === "grid" && (
        <>
          {counter.loose.length === 0 && <p className="mb-3 text-ink-2">{t("retail.c.looseEmpty")}</p>}
          <ul className="grid grid-cols-2 gap-2">
            {counter.loose.map((i) => (
              <li key={i.barcode}>
                <button type="button" onClick={() => setStep({ k: "sell", item: i })} className="pressable flex min-h-16 w-full flex-col justify-center rounded-xl border border-line-strong px-3 py-2 text-left">
                  <span className="break-words font-bold leading-tight">{i.name}</span>
                  <span className="num text-[13px] text-ink-2">
                    {rupees(i.pricePaise)} {perText(i.per)}
                  </span>
                </button>
              </li>
            ))}
            <li>
              <button type="button" onClick={() => setStep({ k: "new" })} className="pressable flex min-h-16 w-full items-center gap-2 rounded-xl border border-dashed border-line-strong px-3 py-2 text-left font-bold text-primary-ink">
                <IconPlus size={18} /> {t("retail.c.looseAdd")}
              </button>
            </li>
          </ul>
        </>
      )}
      {step.k === "new" && <NewLoose onSave={(name, paise, per) => setStep({ k: "sell", item: counter.saveLoose(name, paise, per) })} />}
      {step.k === "sell" && (
        <>
          <p className="num flex items-center justify-between gap-2 text-ink-2">
            {rupees(step.item.pricePaise)} {perText(step.item.per)}
            <button type="button" onClick={() => setStep({ k: "price", item: step.item })} className="min-h-11 font-bold text-primary-ink underline">
              {t("retail.c.changePrice")}
            </button>
          </p>
          {step.item.per === "pc" ? <Pieces item={step.item} initial={line?.qty} onSell={sell} /> : <Weights item={step.item} onSell={sell} />}
          {canForget && !line && (
            <button
              type="button"
              onClick={() => {
                void counter.forgetLoose(step.item.barcode);
                setStep({ k: "grid" });
              }}
              className="mt-2 min-h-11 text-[14px] font-bold text-danger underline"
            >
              {t("retail.c.looseForget")}
            </button>
          )}
        </>
      )}
      {step.k === "price" && (
        <PriceForm
          label={`${t("retail.manualPrice")} (₹, ${perText(step.item.per)})`}
          initial={step.item.pricePaise}
          mrp={false}
          onBill={(p) => {
            if (line) counter.price(line.id, p, "bill");
            setStep({ k: "sell", item: { ...step.item, pricePaise: p } });
          }}
          onAlways={(p) => {
            const item = { ...step.item, pricePaise: p };
            counter.repriceLoose(item);
            setStep({ k: "sell", item });
          }}
        />
      )}
    </Sheet>
  );
}

function Weights({ item, onSell }: { item: StoreItem; onSell: (item: StoreItem, sale: Sale) => boolean }) {
  const litre = item.per === "L";
  const [weight, setWeight] = useState("");
  const [big, setBig] = useState(false);
  const [worth, setWorth] = useState("");
  const [err, setErr] = useState<"weight" | "worth" | null>(null);
  const units = litre ? ["ml", "L"] : ["g", "kg"];
  const worthPaise = parseRupees(worth);
  const preview = worthPaise === null ? null : looseLine("l", item, { worthPaise });
  return (
    <>
      <div className="mt-1 grid grid-cols-4 gap-2">
        {QUICK.map((g) => (
          <Button key={g} variant="secondary" className="num !px-1" onClick={() => onSell(item, { amount: g })}>
            {g === "1000" ? `1 ${units[1]}` : `${g} ${units[0]}`}
          </Button>
        ))}
      </div>
      <form
        className="mt-3 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const amount = parseWeight(weight, big);
          setErr(amount && onSell(item, { amount }) ? null : "weight");
        }}
      >
        <TextField className="min-w-0 flex-1" label={t("retail.c.otherWeight")} inputMode="decimal" autoComplete="off" value={weight} onChange={(e) => setWeight(decimalInput(e.target.value, 6, 3))} />
        <div role="group" aria-label={t("retail.c.unit")} className="flex">
          {units.map((u, i) => (
            <button key={u} type="button" aria-pressed={big === (i === 1)} onClick={() => setBig(i === 1)} className={`min-h-12 min-w-11 border border-line-strong px-2 font-bold first:rounded-l-xl last:rounded-r-xl ${big === (i === 1) ? "bg-primary text-on-primary" : "bg-surface"}`}>
              {u}
            </button>
          ))}
        </div>
        <Button type="submit" aria-label={t("retail.c.addWeight")}>
          {t("retail.add")}
        </Button>
      </form>
      <form
        className="mt-3 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setErr(worthPaise !== null && onSell(item, { worthPaise }) ? null : "worth");
        }}
      >
        <TextField className="min-w-0 flex-1" label={t("retail.c.worth")} inputMode="decimal" autoComplete="off" value={worth} onChange={(e) => setWorth(decimalInput(e.target.value, 6, 2))} />
        <Button type="submit" aria-label={t("retail.c.addWorth")}>
          {t("retail.add")}
        </Button>
      </form>
      {preview && (
        <p role="status" className="num mt-1 text-[15px] font-bold">
          {t("retail.c.weigh", { amount: soldText(preview) })}
        </p>
      )}
      {err && (
        <p role="alert" className="mt-1 font-bold text-danger">
          {t(err === "weight" ? "retail.c.weightInvalid" : "retail.c.worthInvalid")}
        </p>
      )}
    </>
  );
}

function Pieces({ item, initial, onSell }: { item: StoreItem; initial?: number; onSell: (item: StoreItem, sale: Sale) => boolean }) {
  const [n, setN] = useState(String(initial ?? ""));
  const [err, setErr] = useState(false);
  return (
    <>
      <div className="mt-1 grid grid-cols-4 gap-2">
        {[1, 2, 6, 12].map((q) => (
          <Button key={q} variant="secondary" className="num" onClick={() => onSell(item, { qty: q })}>
            {q}
          </Button>
        ))}
      </div>
      <form
        className="mt-3 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setErr(!onSell(item, { qty: Number(n) }));
        }}
      >
        <TextField className="min-w-0 flex-1" label={t("retail.c.pieces")} inputMode="numeric" autoComplete="off" value={n} onChange={(e) => setN(digitsInput(e.target.value, 2))} error={err ? t("retail.c.piecesInvalid") : null} />
        <Button type="submit">{t("retail.add")}</Button>
      </form>
    </>
  );
}

function NewLoose({ onSave }: { onSave: (name: string, paise: number, per: Per) => void }) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [per, setPer] = useState<Per>("kg");
  const [err, setErr] = useState<"name" | "price" | null>(null);
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const paise = parseRupees(price);
        if (!name.trim()) return setErr("name");
        if (paise === null) return setErr("price");
        onSave(name, paise, per);
      }}
    >
      <TextField label={t("retail.manualName")} autoComplete="off" maxLength={60} data-autofocus value={name} onChange={(e) => setName(e.target.value)} error={err === "name" ? t("retail.c.nameNeeded") : null} />
      <fieldset>
        <legend className="text-[14px] font-bold text-ink-2">{t("retail.c.soldBy")}</legend>
        <div className="mt-1 grid grid-cols-3 gap-2">
          {PERS.map((p) => (
            <label key={p} className={`flex min-h-12 cursor-pointer items-center justify-center rounded-xl border px-2 text-center font-bold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary ${per === p ? "border-primary bg-primary text-on-primary" : "border-line-strong"}`}>
              <input type="radio" name="per" className="sr-only" checked={per === p} onChange={() => setPer(p)} />
              {perText(p)}
            </label>
          ))}
        </div>
      </fieldset>
      <TextField label={`${t("retail.manualPrice")} (₹, ${perText(per)})`} inputMode="decimal" autoComplete="off" value={price} onChange={(e) => setPrice(decimalInput(e.target.value, 6, 2))} error={err === "price" ? t("retail.priceInvalid") : null} />
      <Button type="submit">{t("retail.c.save")}</Button>
    </form>
  );
}
