"use client";
// Prices: asked once for a packet the shop has not sold before, and corrected by tapping any price.
import { useState } from "react";
import { Button, Sheet, TextField } from "@/components/ui";
import { t } from "@/lib/i18n";
import { decimalInput } from "@/lib/inputRules";
import { isLoose, parseRupees, unitPrice, type Line, type StoreItem } from "@/retail/basket";
import { lineName } from "@/retail/useBill";

export const perText = (per: StoreItem["per"]) => t(`retail.c.per.${per ?? "pack"}`);
const typed = (paise: number | undefined) => (paise === undefined ? "" : String(paise / 100));

/** One price box. `onAlways` alone: a single Save. */
export function PriceForm({ label, initial, mrp, onBill, onAlways }: { label: string; initial?: number; mrp: boolean; onBill?: (paise: number) => void; onAlways?: (paise: number) => void }) {
  const [price, setPrice] = useState(typed(initial));
  const [err, setErr] = useState(false);
  const save = (fn?: (paise: number) => void) => {
    const paise = parseRupees(price);
    setErr(paise === null);
    if (paise !== null) fn?.(paise);
  };
  const both = onBill && onAlways;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(onAlways ?? onBill);
      }}
    >
      <TextField label={label} inputMode="decimal" autoComplete="off" enterKeyHint="done" data-autofocus value={price} onFocus={(e) => e.target.select()} onChange={(e) => setPrice(decimalInput(e.target.value, 6, 2))} error={err ? t("retail.priceInvalid") : null} />
      {mrp && <p className="mt-2 text-[14px] text-ink-2">{t("retail.c.mrp")}</p>}
      <div className={`mt-3 grid gap-2 ${both ? "grid-cols-2" : ""}`}>
        {both && (
          <Button variant="secondary" onClick={() => save(onBill)}>
            {t("retail.c.thisBill")}
          </Button>
        )}
        <Button type="submit">{t(both ? "retail.c.always" : "retail.c.save")}</Button>
      </div>
    </form>
  );
}

/** Tap a price: this bill only, or from now on. A line from a bill photo is not in the shop's list, so it has one Save. */
export function PriceSheet({ line, onPrice, onClose }: { line: Line; onPrice: (paise: number, scope: "bill" | "always") => void; onClose: () => void }) {
  return (
    <Sheet title={lineName(line) || t("retail.unknownItem")} onClose={onClose}>
      <PriceForm
        label={`${t("retail.manualPrice")} (₹, ${perText(line.item?.per)})`}
        initial={(line.bill?.soldWeight ? line.item?.pricePaise : undefined) ?? unitPrice(line)?.paise}
        mrp={!isLoose(line)}
        onBill={(p) => onPrice(p, "bill")}
        onAlways={line.item ? (p) => onPrice(p, "always") : undefined}
      />
    </Sheet>
  );
}

/** The first sale of a packet. The name fills in by itself when the lookup finds the product. */
export function NewItemSheet({ line, onSave, onSkip }: { line: Line; onSave: (name: string, paise: number) => void; onSkip: () => void }) {
  const [name, setName] = useState<string | null>(null);
  const [price, setPrice] = useState(typed(unitPrice(line)?.paise));
  const [err, setErr] = useState<"name" | "price" | null>(null);
  const shown = name ?? lineName(line);
  const looking = line.lookup.k === "pending";
  return (
    <Sheet title={t("retail.c.newItem")} onClose={onSkip}>
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const paise = parseRupees(price);
          if (paise === null) return setErr("price");
          if (!shown.trim() && !looking) return setErr("name");
          onSave(shown, paise);
        }}
      >
        <p className="num text-[13px] text-ink-3">{line.barcode}</p>
        <TextField label={`${t("retail.manualPrice")} (₹)`} inputMode="decimal" autoComplete="off" enterKeyHint="done" data-autofocus value={price} onChange={(e) => setPrice(decimalInput(e.target.value, 6, 2))} error={err === "price" ? t("retail.priceInvalid") : null} />
        <TextField label={t("retail.manualName")} autoComplete="off" maxLength={60} value={shown} onChange={(e) => setName(e.target.value)} hint={looking && !shown ? t("retail.c.nameComing") : undefined} error={err === "name" ? t("retail.c.nameNeeded") : null} />
        <p className="text-[14px] text-ink-2">{t("retail.c.mrp")}</p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={onSkip}>
            {t("retail.c.skip")}
          </Button>
          <Button type="submit">{t("retail.c.save")}</Button>
        </div>
      </form>
    </Sheet>
  );
}
