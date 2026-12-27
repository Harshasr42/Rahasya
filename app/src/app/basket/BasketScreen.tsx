"use client";
// What the shop's QR opens. The basket is in the part of the address after #, which never reaches our server. A second
// scan in the same tab changes only that part, so it is listened to.
import { useMemo, useSyncExternalStore } from "react";
import { BasketPage, BasketView } from "@/components/BasketView";
import { Alert, Loader } from "@/components/ui";
import { publicOrigin } from "@/lib/apiUrl";
import { t } from "@/lib/i18n";
import { useBasketLookup } from "@/lib/useBasketLookup";
import { decodeBasket } from "@/retail/basketCode";
import { basketItems } from "@/retail/basketItems";

const subscribe = (f: () => void) => {
  window.addEventListener("hashchange", f);
  return () => window.removeEventListener("hashchange", f);
};
// Next keeps this page alive after leaving it; the address then belongs to another page.
let last = "";
const read = () => (/^\/basket\/?$/.test(window.location.pathname) ? (last = window.location.hash) : last);

export function BasketScreen() {
  const hash = useSyncExternalStore(subscribe, read, () => null);
  const d = useMemo(() => (hash === null ? null : decodeBasket(hash)), [hash]);
  const codes = useMemo(() => (d?.k === "ok" ? d.items.flatMap((i) => i.code ?? []) : []), [d]);
  const { answers, retry } = useBasketLookup(codes);
  const items = useMemo(() => (d?.k === "ok" ? basketItems(d.items, answers) : []), [d, answers]);
  if (d?.k === "ok") return <BasketView key={hash} items={items} retry={retry} url={() => `${publicOrigin()}/basket${hash}`} />;
  return <BasketPage>{d === null ? <Loader label={t("bshare.loading")} /> : <Alert tone={d.k === "empty" ? "info" : "danger"}>{t(d.k === "empty" ? "bshare.p3.empty" : "bshare.p3.broken")}</Alert>}</BasketPage>;
}
