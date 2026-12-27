"use client";
// The customer's basket, on the customer's phone: what it means for their family, the biggest sugar and sodium sources,
// then every item with its source. The family part runs here only; this file never makes a request.
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { basketMessage } from "@/share/basketMessage";
import { whatsappLink } from "@/share/nutritionSummary";
import { t } from "@/lib/i18n";
import { keyOf, recordRecent, setSaved } from "@/lib/recents";
import { basketInsights, buildBasket, type Swap } from "@/retail/basketInsights";
import { checkItems, toLine, type Item } from "@/retail/basketItems";
import type { CardBody } from "@/retail/billCard";
import { billFacts, cardFacts } from "@/retail/billFacts";
import { purchase, purchaseText } from "@/retail/billView";
import { BasketFamily } from "./BasketFamily";
import { SK } from "./stitchKit";
import { Button, Sym } from "./ui";

const SRC = { open_food_facts: "retail.r.valuesOff", catalogue: "retail.r.valuesCatalogue", community: "retail.r.valuesCommunity", sample: "retail.r.valuesSample" } as const;

export function BasketPage({ children }: { children: ReactNode }) {
  return (
    <main className="flex w-full flex-1 flex-col gap-gutter-lg px-page-margin pb-[calc(var(--nav-h)+7rem)] pt-6">
      <h1 className="font-headline text-headline-lg">{t("bshare.p3.title")}</h1>
      {children}
    </main>
  );
}

export function BasketView({ items, retry, url, swaps = [], storedFacts = [] }: { items: Item[]; retry: (() => void) | null; url: () => string; swaps?: Swap[]; storedFacts?: CardBody["facts"] }) {
  const checks = useMemo(() => checkItems(items), [items]);
  const ins = useMemo(() => {
    const lines = items.filter((i) => i.answer?.k === "found").map(toLine);
    // An item in an old link without a barcode can't be looked up: its stored amount is all there is.
    const only = new Set(items.filter((i) => !i.code && i.stored).map((i) => i.title));
    const stored = storedFacts.filter((f) => f.kind === "item_amount" && "item" in f && only.has(f.item as string));
    return basketInsights({ store: "", facts: [...(cardFacts(billFacts(lines)) as CardBody["facts"]), ...stored], basket: buildBasket(lines) });
  }, [items, storedFacts]);
  const looking = items.filter((i) => i.answer?.k === "looking").length;
  const [saved, setSavedN] = useState<number | null>(null);

  function save() {
    let n = 0;
    const seen = new Set<string>();
    for (const i of items) {
      const cat = i.answer?.k === "found" && i.answer.current.scanId.startsWith("cat:") ? i.answer.current.scanId.slice(4) : null;
      const entry = cat ? { kind: "catalogue" as const, ref: cat } : i.code && (i.answer?.k === "found" || i.stored) ? { kind: "barcode" as const, ref: i.code } : null;
      if (!entry || seen.has(keyOf(entry))) continue;
      seen.add(keyOf(entry));
      if (recordRecent({ ...entry, label: i.title, checkedAt: null, sample: false }) && setSaved(keyOf(entry), true)) n++;
    }
    setSavedN(n);
  }

  return (
    <BasketPage>
      {(looking > 0 || retry) && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-info-wash px-gutter-lg py-gutter-sm text-[15px]">
          <span>{t(retry ? "bshare.p3.busy" : "bshare.p3.lookingN", { n: retry ? items.filter((i) => i.answer?.k === "busy").length : looking })}</span>
          {retry && (
            <button type="button" onClick={retry} className="min-h-11 font-bold text-primary-ink underline">
              {t("app.retry")}
            </button>
          )}
        </div>
      )}
      <BasketFamily checks={checks} />

      <section aria-labelledby="src-h" className={SK.card}>
        <h2 id="src-h" className={SK.h2}>
          {t("bshare.contribTitle")}
        </h2>
        <p className="mt-1">{ins.topSugar.length ? t("bshare.topSugar", { list: ins.topSugar.map((c) => `${c.item} (${c.display})`).join(", ") }) : t("bshare.noSugar")}</p>
        <p className="mt-1">{ins.topSodium.length ? t("bshare.topSodium", { list: ins.topSodium.map((c) => `${c.item} (${c.display})`).join(", ") }) : t("bshare.noSodium")}</p>
        <p className="mt-1 text-[14px] text-ink-2">{t("bshare.p3.wholeNote")}</p>
        {ins.balance && <p className="mt-2 text-[14px] text-ink-2">{t("bshare.balance", ins.balance)}</p>}
        {swaps.map((s) => (
          <p key={s.name} className="mt-2 text-[14px] text-ink-2">
            {t("bshare.swap", { item: s.forItem, name: s.name, from: s.from, to: s.to })}
          </p>
        ))}
      </section>

      <section aria-labelledby="items-h" className={SK.card}>
        <h2 id="items-h" className={SK.h2}>
          {t("bshare.p3.items", { n: items.length })}
        </h2>
        <ul className="mt-1 divide-y divide-line">
          {items.map((i) => (
            <Row key={i.id} item={i} />
          ))}
        </ul>
      </section>

      <section className="grid gap-2">
        <a href={whatsappLink(basketMessage(url(), ins))} target="_blank" rel="noopener noreferrer" className={SK.primary}>
          <Sym name="send" className="text-[20px]" />
          {t("share.button")}
        </a>
        <p className="text-[14px] text-ink-2">{t("bshare.p3.shareNote")}</p>
        <Button variant="secondary" onClick={save} disabled={looking > 0}>
          {t("bshare.p3.save")}
        </Button>
        {saved !== null && (
          <p role="status" className="text-[14px]">
            {t("bshare.saved", { n: saved })}{" "}
            <Link href="/saved" className="font-bold text-primary-ink underline">
              {t("bshare.openSaved")}
            </Link>
          </p>
        )}
      </section>
    </BasketPage>
  );
}

function Row({ item: i }: { item: Item }) {
  const a = i.answer;
  const found = a?.k === "found" ? toLine(i).lookup : null;
  const note =
    found?.k === "nutrition"
      ? t(SRC[found.source])
      : found
        ? t("bshare.p3.noValues")
        : i.loose
          ? t("bshare.p3.loose")
          : a?.k === "looking" || a?.k === "busy"
            ? t(a.k === "looking" ? "retail.status.pending" : "bshare.p3.itemBusy")
            : t(a?.k === "unsure" ? "bshare.p3.unsure" : i.stored ? "bshare.p3.fromShop" : "bshare.p3.none");
  const photo = !i.loose && (found ? found.k !== "nutrition" : a === null || a.k === "none" || a.k === "unsure");
  return (
    <li className="py-gutter-sm" data-item={a?.k ?? (i.loose ? "loose" : "named")}>
      <p className="break-words font-bold">
        {i.title}
        <span className="num font-normal text-ink-2"> · {purchaseText(purchase(toLine(i)))}</span>
      </p>
      <p className="text-[14px] text-ink-2 first-letter:uppercase">{note}</p>
      {photo && (
        <Link href={i.code ? `/scan?barcode=${i.code}` : "/scan"} className="inline-flex min-h-11 items-center font-bold text-primary-ink underline">
          {t("retail.r.photoLabel")}
          <span className="sr-only">: {i.title}</span>
        </Link>
      )}
    </li>
  );
}
