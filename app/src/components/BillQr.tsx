"use client";
// The customer's QR. The basket is inside it, so it appears at once, offline and with nothing uploaded. A bill too big for
// a QR a phone can read uses the private 7-day link, made only when the shop taps for it. No customer data.
import { useMemo, useState } from "react";
import { publicOrigin } from "@/lib/apiUrl";
import { makeLink } from "@/lib/shareLinksClient";
import { t } from "@/lib/i18n";
import type { Line } from "@/retail/basket";
import { encodeBasket } from "@/retail/basketCode";
import { billFacts, cardFacts } from "@/retail/billFacts";
import { buildBasket } from "@/retail/basketInsights";
import { Button } from "./ui";
import { QrCode } from "./QrCode";

/** What a private link may hold of the item list (its schema's limit). */
const LINK_CODE_MAX = 16_000;
type State = { k: "idle" } | { k: "making" } | { k: "ready"; url: string } | { k: "error"; reason: "not_enabled" | "sign_in" | "failed" };

export function BillQr({ lines, store, sample }: { lines: Line[]; store: string; sample: boolean }) {
  const [state, setState] = useState<State>({ k: "idle" });
  const small = useMemo(() => encodeBasket(lines), [lines]);
  async function make() {
    setState({ k: "making" });
    const whole = encodeBasket(lines, LINK_CODE_MAX);
    const r = await makeLink({ store, facts: cardFacts(billFacts(lines)), basket: buildBasket(lines), ...(whole.ok ? { code: whole.code } : {}) }, store);
    if (!r.ok) return setState({ k: "error", reason: r.reason });
    setState({ k: "ready", url: new URL(`/share/${new URL(r.url).pathname.split("/").pop() ?? ""}`, r.url).toString() });
  }
  if (!lines.length) return null;
  const url = small.ok ? `${publicOrigin()}/basket#${small.code}` : state.k === "ready" ? state.url : null;
  return (
    <section aria-labelledby="qr-h" className="mt-5 rounded-2xl border border-line bg-surface p-4">
      <h2 id="qr-h" className="text-lg font-semibold">
        {t("bshare.qrTitle")}
      </h2>
      <p className="text-[14px] text-ink-3">{t(small.ok ? "bshare.p3.qrLead" : "bshare.p3.qrBig")}</p>
      {url && (
        <div className="mt-3 flex justify-center" data-qr>
          <QrCode value={url} label={t("bshare.p3.qrAlt")} size={360} level="L" className="h-auto w-full max-w-[360px]" />
        </div>
      )}
      {!small.ok && (
        <>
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
              {t(`bshare.err.${state.reason}`)}{" "}
              <button type="button" onClick={() => void make()} className="min-h-11 text-primary-ink underline">
                {t("app.retry")}
              </button>
            </p>
          )}
        </>
      )}
    </section>
  );
}
