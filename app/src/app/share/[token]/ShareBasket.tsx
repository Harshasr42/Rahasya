"use client";
// A bill too big for a QR, and links made earlier: the same basket page, with the item list read from the 7-day link.
// Products are looked up again by barcode; what the link stored is only used to add warnings.
import { use, useEffect, useMemo, useState } from "react";
import { BasketPage, BasketView } from "@/components/BasketView";
import { apiUrl } from "@/lib/apiUrl";
import { t } from "@/lib/i18n";
import { useBasketLookup } from "@/lib/useBasketLookup";
import { cardCode, cardItems } from "@/retail/basketItems";
import type { Swap } from "@/retail/basketInsights";
import type { CardBody } from "@/retail/billCard";

type Load = { k: "loading" } | { k: "gone" } | { k: "error" } | { k: "ready"; card: CardBody; swaps: Swap[] };

export function ShareBasket({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [load, setLoad] = useState<Load>({ k: "loading" });
  useEffect(() => {
    const ac = new AbortController();
    fetch(apiUrl(`/api/share/${encodeURIComponent(token)}/basket`), { cache: "no-store", signal: ac.signal })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as { card?: CardBody; swaps?: Swap[] } | null;
        setLoad(res.ok && body?.card ? { k: "ready", card: body.card, swaps: body.swaps ?? [] } : { k: res.status === 404 ? "gone" : "error" });
      })
      .catch((e) => (e as Error).name !== "AbortError" && setLoad({ k: "error" }));
    return () => ac.abort();
  }, [token]);
  const card = load.k === "ready" ? load.card : null;
  const codes = useMemo(() => (card ? cardCode(card).flatMap((i) => i.code ?? []) : []), [card]);
  const { answers, retry } = useBasketLookup(codes);
  const items = useMemo(() => (card ? cardItems(card, answers) : []), [card, answers]);

  if (load.k === "ready") return <BasketView items={items} retry={retry} swaps={load.swaps} storedFacts={load.card.facts} url={() => window.location.href} />;
  return (
    <BasketPage>
      {load.k === "loading" ? (
        <p role="status">{t("bshare.loading")}</p>
      ) : (
        <p role="alert" className="font-bold">
          {t(load.k === "gone" ? "bshare.gone" : "bshare.error")}
        </p>
      )}
    </BasketPage>
  );
}
