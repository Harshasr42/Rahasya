"use client";
// End of bill (counter): makes the secure 7-day share link, shows the summary card PNG and a QR the customer scans
// with their own phone. No customer data.
import { useMemo, useState } from "react";
import { apiUrl } from "@/lib/apiUrl";
import { makeLink } from "@/lib/shareLinksClient";
import { t } from "@/lib/i18n";
import type { Line } from "@/retail/basket";
import { billFacts, cardFacts } from "@/retail/billFacts";
import { buildBasket } from "@/retail/basketInsights";
import { Button } from "./ui";
import { QrCode } from "./QrCode";

type State = { k: "idle" } | { k: "making" } | { k: "ready"; url: string; token: string } | { k: "error"; reason: "not_enabled" | "sign_in" | "failed" };

export function BillQr({ lines, store, sample }: { lines: Line[]; store: string; sample: boolean }) {
  const [state, setState] = useState<State>({ k: "idle" });
  const facts = useMemo(() => billFacts(lines), [lines]);
  const basket = useMemo(() => buildBasket(lines), [lines]);
  async function make() {
    setState({ k: "making" });
    const r = await makeLink({ store, facts: cardFacts(facts), basket }, store);
    if (!r.ok) return setState({ k: "error", reason: r.reason });
    const token = new URL(r.url).pathname.split("/").pop() ?? "";
    setState({ k: "ready", url: new URL(`/share/${token}`, r.url).toString(), token });
  }
  const waiting = lines.filter((l) => l.lookup.k === "pending").length;
  const pendingNote = waiting > 0 && (
    <p role="status" className="mt-1 text-[14px] font-bold text-ink-2">
      {t("bshare.waiting", { n: waiting })}
    </p>
  );
  if (!facts.some((f) => f.kind === "item_amount"))
    return <div className="mt-5 rounded-2xl border border-line bg-surface p-4 text-[14px] text-ink-2">{pendingNote || t("bshare.nothing")}</div>;
  return (
    <section aria-labelledby="qr-h" className="mt-5 rounded-2xl border border-line bg-surface p-4">
      <h2 id="qr-h" className="text-lg font-semibold">
        {t("bshare.qrTitle")}
      </h2>
      <p className="text-[14px] text-ink-3">{t("bshare.qrLead")}</p>
      {sample && <p className="mt-1 text-[13px] font-bold text-ink-2">{t("bshare.sampleNote")}</p>}
      {state.k !== "ready" && pendingNote}
      {state.k === "idle" && (
        <Button className="mt-3" disabled={sample} onClick={() => void make()}>
          {t("bshare.qrMake")}
        </Button>
      )}
      {state.k === "making" && (
        <p role="status" className="mt-3 font-bold">
          {t("bshare.qrMaking")}
        </p>
      )}
      {state.k === "error" && (
        <p role="alert" className="mt-3 font-bold text-danger">
          {t(`bshare.err.${state.reason}`)}{" "}
          <button type="button" onClick={() => void make()} className="min-h-11 text-primary-ink underline">
            {t("app.retry")}
          </button>
        </p>
      )}
      {state.k === "ready" && (
        <div className="mt-3 flex flex-col items-center gap-4">
          <QrCode value={state.url} label={t("bshare.qrAlt")} size={260} />
          {/* eslint-disable-next-line @next/next/no-img-element -- the server-drawn PNG card */}
          <img src={apiUrl(`/api/share/${state.token}`)} alt={t("bshare.cardAlt")} className="max-h-72 w-auto rounded-lg border border-line" />
        </div>
      )}
    </section>
  );
}
