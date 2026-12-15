"use client";
// End of bill (counter): makes the secure 7-day share link, shows the summary card PNG and a QR the customer scans
// with their own phone. Optional: send the same link on WhatsApp automatically, only with the customer's consent and
// only if the store's server has WhatsApp switched on. The customer's number lives in this component's memory only.
import { useEffect, useMemo, useState } from "react";
import { api, ApiError } from "@/lib/browser";
import { apiUrl } from "@/lib/apiUrl";
import { makeLink } from "@/lib/shareLinksClient";
import { t } from "@/lib/i18n";
import { normalisePhone, maskPhone, type Line } from "@/retail/basket";
import { billFacts } from "@/retail/billFacts";
import { buildBasket } from "@/retail/basketInsights";
import { Button } from "./ui";
import { QrCode } from "./QrCode";

type State = { k: "idle" } | { k: "making" } | { k: "ready"; url: string; token: string } | { k: "error"; reason: "not_enabled" | "sign_in" | "failed" };
type Send = "idle" | "sending" | "sent" | "off" | "failed";

export function BillQr({ lines, store, sample }: { lines: Line[]; store: string; sample: boolean }) {
  const [state, setState] = useState<State>({ k: "idle" });
  const facts = useMemo(() => billFacts(lines), [lines]);
  const basket = useMemo(() => buildBasket(lines), [lines]);
  async function make() {
    setState({ k: "making" });
    const r = await makeLink({ store, facts, basket }, store);
    if (!r.ok) return setState({ k: "error", reason: r.reason });
    const token = new URL(r.url).pathname.split("/").pop() ?? "";
    setState({ k: "ready", url: new URL(`/share/${token}`, r.url).toString(), token });
  }
  if (!facts.some((f) => f.kind === "item_amount")) return null;
  return (
    <section aria-labelledby="qr-h" className="mt-5 rounded-2xl border border-line bg-surface p-4">
      <h2 id="qr-h" className="text-lg font-semibold">
        {t("bshare.qrTitle")}
      </h2>
      <p className="text-[14px] text-ink-3">{t("bshare.qrLead")}</p>
      {sample && <p className="mt-1 text-[13px] font-bold text-ink-2">{t("bshare.sampleNote")}</p>}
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
          {t(`bshare.err.${state.reason}`)}
        </p>
      )}
      {state.k === "ready" && (
        <div className="mt-3 flex flex-wrap items-start gap-4">
          <QrCode value={state.url} label={t("bshare.qrAlt")} size={200} />
          {/* eslint-disable-next-line @next/next/no-img-element -- the server-drawn PNG card */}
          <img src={apiUrl(`/api/share/${state.token}`)} alt={t("bshare.cardAlt")} className="max-h-72 w-auto rounded-lg border border-line" />
          <AutoSend token={state.token} />
        </div>
      )}
    </section>
  );
}

function AutoSend({ token }: { token: string }) {
  const [consent, setConsent] = useState(false);
  const [phone, setPhone] = useState("");
  const [send, setSend] = useState<Send>("idle");
  useEffect(() => {
    const wipe = () => setPhone("");
    window.addEventListener("pagehide", wipe);
    return () => window.removeEventListener("pagehide", wipe);
  }, []);
  const e164 = normalisePhone(phone);
  async function go() {
    if (!consent || !e164) return;
    setSend("sending");
    try {
      await api("/api/retail/whatsapp-send", { method: "POST", body: JSON.stringify({ to: e164, token, consent: true }) });
      setSend("sent");
    } catch (e) {
      setSend(e instanceof ApiError && e.code === "not_enabled" ? "off" : "failed");
    } finally {
      setPhone("");
      setConsent(false);
    }
  }
  return (
    <details className="w-full rounded-xl border border-line bg-bg p-3">
      <summary className="cursor-pointer font-bold">{t("bshare.autoTitle")}</summary>
      <label className="mt-2 flex min-h-11 items-start gap-3 font-bold">
        <input type="checkbox" className="mt-1 size-5 accent-[var(--color-ink)]" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        {t("bshare.autoConsent")}
      </label>
      <input inputMode="tel" autoComplete="off" aria-label={t("retail.phone")} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" className="mt-1 min-h-12 w-full rounded-xl border border-line bg-surface px-3 text-lg font-bold" />
      {e164 && <p className="mt-1 text-[13px]">{maskPhone(e164)}</p>}
      <Button className="mt-2" disabled={!consent || !e164 || send === "sending"} onClick={() => void go()}>
        {t("bshare.autoSend")}
      </Button>
      {send !== "idle" && send !== "sending" && (
        <p role={send === "sent" ? "status" : "alert"} className="mt-1 text-[13px] font-bold">
          {t(`bshare.auto.${send}`)}
        </p>
      )}
    </details>
  );
}
