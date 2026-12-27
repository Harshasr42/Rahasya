"use client";
// What the customer sees after scanning the store's QR: the bill card, three takeaways, then two one-tap actions that
// work ON THIS DEVICE only — "Check for My Family" (Family Lens profiles never leave the device) and "Save Basket to
// Kitchen Staples" (starred items in this device's Saved list).
import Link from "next/link";
import { use, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui";
import { apiUrl } from "@/lib/apiUrl";
import { t } from "@/lib/i18n";
import { keyOf, recordRecent, setSaved } from "@/lib/recents";
import { liveMembers, useFamily } from "@/family/store";
import { familyCheck } from "@/family/basketFit";
import { basketInsights, type Swap } from "@/retail/basketInsights";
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

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-[calc(var(--nav-h)+7rem)] pt-6">
      <h1 className="text-2xl font-semibold">{t("bshare.pageTitle")}</h1>
      {load.k === "loading" && (
        <p role="status" className="mt-3">
          {t("bshare.loading")}
        </p>
      )}
      {load.k === "gone" && (
        <p role="alert" className="mt-3 font-bold">
          {t("bshare.gone")}
        </p>
      )}
      {load.k === "error" && (
        <p role="alert" className="mt-3 font-bold text-danger">
          {t("bshare.error")}
        </p>
      )}
      {load.k === "ready" && <Ready token={token} card={load.card} swaps={load.swaps} />}
    </main>
  );
}

function Ready({ token, card, swaps }: { token: string; card: CardBody; swaps: Swap[] }) {
  const ins = useMemo(() => basketInsights(card), [card]);
  const fam = useFamily();
  const members = liveMembers(fam);
  const basket = card.basket ?? [];
  const [rows, setRows] = useState<ReturnType<typeof familyCheck> | null>(null);
  const [savedN, setSavedN] = useState<number | null>(null);

  function save() {
    let n = 0;
    for (const b of basket) {
      const entry = b.ref ? { kind: "catalogue" as const, ref: b.ref } : b.code ? { kind: "barcode" as const, ref: b.code } : null;
      if (entry && recordRecent({ ...entry, label: b.name, checkedAt: null, sample: false }) && setSaved(keyOf(entry), true)) n++;
    }
    setSavedN(n);
  }

  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- the server-drawn PNG card */}
      <img src={apiUrl(`/api/share/${token}`)} alt={t("bshare.cardAlt")} className="mt-3 w-full rounded-xl border border-line" />
      <p className="mt-1 text-[12px] text-ink-3">{card.store}</p>

      <section aria-labelledby="tk-h" className="mt-4 rounded-2xl border border-line bg-surface p-4">
        <h2 id="tk-h" className="text-lg font-semibold">
          {t("bshare.takeaways")}
        </h2>
        <ol className="mt-2 space-y-3 text-[15px]">
          {ins.balance && (
            <li>
              <b>{t("bshare.balanceTitle")}</b>
              <br />
              {t("bshare.balance", ins.balance)}
            </li>
          )}
          <li>
            <b>{t("bshare.contribTitle")}</b>
            <br />
            {ins.topSugar.length ? t("bshare.topSugar", { list: ins.topSugar.map((c) => `${c.item} (${c.display})`).join(", ") }) : t("bshare.noSugar")}
            <br />
            {ins.topSodium.length ? t("bshare.topSodium", { list: ins.topSodium.map((c) => `${c.item} (${c.display})`).join(", ") }) : t("bshare.noSodium")}
          </li>
          <li>
            <b>{t("bshare.swapsTitle")}</b>
            <br />
            {swaps.length ? swaps.map((s) => t("bshare.swap", { item: s.forItem, name: s.name, from: s.from, to: s.to })).join(" · ") : t("bshare.noSwaps")}
          </li>
        </ol>
      </section>

      {ins.notChecked.length > 0 && <p className="mt-4 rounded-2xl border border-line bg-surface p-4 text-[15px]">{t("bshare.notChecked", { list: ins.notChecked.join(", ") })}</p>}

      {basket.length > 0 && (
        <section className="mt-4 grid gap-2">
          <Button onClick={() => setRows(familyCheck(basket, members))}>{t("bshare.checkFamily")}</Button>
          {fam.ready && members.length === 0 && rows && (
            <p className="text-[14px]">
              {t("bshare.noMembers")}{" "}
              <Link href="/family" className="font-bold text-primary-ink underline">
                {t("who.addFamily")}
              </Link>
            </p>
          )}
          {rows && rows.length > 0 && (
            <ul aria-label={t("bshare.familyResult")} className="space-y-2">
              {rows.map((r) => (
                <li key={r.memberId} className="rounded-xl border border-line bg-surface p-3 text-[14px]">
                  <b>{r.name}</b>
                  <br />
                  {r.avoid.length > 0 && <span className="font-bold text-danger">{t("bshare.avoid", { list: r.avoid.join(", ") })} </span>}
                  {r.check.length > 0 && <span>{t("bshare.check", { list: r.check.join(", ") })} </span>}
                  <span className="text-ink-2">{t("bshare.fits", { n: r.fits })}</span>
                </li>
              ))}
              <li className="text-[12px] text-ink-3">{t("bshare.onDevice")}</li>
            </ul>
          )}
          <Button variant="secondary" onClick={save}>
            {t("bshare.saveBasket")}
          </Button>
          {savedN !== null && (
            <p role="status" className="text-[14px]">
              {t("bshare.saved", { n: savedN })}{" "}
              <Link href="/saved" className="font-bold text-primary-ink underline">
                {t("bshare.openSaved")}
              </Link>
            </p>
          )}
        </section>
      )}
    </>
  );
}
