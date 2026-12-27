"use client";
// "Customer can't scan?": the customer reads and agrees, types their own number, and WhatsApp opens on this device for
// them to send. S1: the number exists only in this component's memory and is never stored, logged or sent to our server.
import { useEffect, useState } from "react";
import { IconExternal } from "@/components/icons";
import { Button } from "@/components/ui";
import { publicOrigin } from "@/lib/apiUrl";
import { currentLang, t, type Lang } from "@/lib/i18n";
import { maskPhone, normalisePhone, waLink, type Line } from "@/retail/basket";
import { buildMessage } from "@/retail/billView";

export function Consent({ store, lines, onOpened, onCancel, opened }: { store: string; lines: Line[]; onOpened: () => void; onCancel: () => void; opened: boolean }) {
  const [agree, setAgree] = useState(false);
  const [prices, setPrices] = useState(false);
  const [phone, setPhone] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [lang, setLang] = useState<Lang>(currentLang());
  // S1: the number exists only in this component's memory. Cleared on share, cancel and new bill (unmount), and when
  // the page is hidden for unload or the back-forward cache.
  useEffect(() => {
    const wipe = () => (setPhone(""), setConfirmed(false));
    window.addEventListener("pagehide", wipe);
    return () => window.removeEventListener("pagehide", wipe);
  }, []);
  const e164 = normalisePhone(phone);
  const appUrl = typeof window !== "undefined" ? publicOrigin() : "";
  const message = buildMessage(lines, { includePrices: prices, storeName: store, appUrl, lang });
  if (opened)
    return (
      <div className="rise mt-6 rounded-2xl border border-line bg-primary-wash p-4">
        <p className="font-extrabold">{t("retail.openedTitle")}</p>
        <p className="mt-1 text-[14px]">{t("retail.openedNote")}</p>
      </div>
    );
  return (
    <section className="rise mt-6 rounded-[24px] border border-line bg-surface p-4" aria-labelledby="consent-h">
      <p className="text-[12px] font-extrabold uppercase tracking-[0.08em] text-on-warning-container">{t("retail.customerReads")}</p>
      <h2 id="consent-h" className="text-2xl font-semibold">
        {t("retail.consentTitle")}
      </h2>
      <p className="mt-1 text-[15px]">{t("retail.consentExplain")}</p>
      <label className="mt-3 flex min-h-11 items-start gap-3 font-bold">
        <input type="checkbox" className="mt-1 size-5 accent-[var(--color-ink)]" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        {t("retail.consentAgree")}
      </label>
      <label className="flex min-h-11 items-start gap-3">
        <input type="checkbox" className="mt-1 size-5 accent-[var(--color-ink)]" checked={prices} onChange={(e) => setPrices(e.target.checked)} />
        {t("retail.consentPrices")}
      </label>
      <fieldset className="mt-2">
        <legend className="text-[13px] font-bold uppercase tracking-[0.06em] text-ink-3">{t("retail.r.msgLang")}</legend>
        <div className="mt-1 flex gap-2">
          {(["en", "kn"] as const).map((x) => (
            <label key={x} className="flex min-h-11 items-center gap-2 font-bold">
              <input type="radio" name="msg-lang" className="size-5 accent-[var(--color-ink)]" checked={lang === x} onChange={() => setLang(x)} />
              {x === "en" ? "English" : "ಕನ್ನಡ"}
            </label>
          ))}
        </div>
      </fieldset>
      <label htmlFor="ph" className="mt-2 block text-[13px] font-bold uppercase tracking-[0.06em] text-ink-3">
        {t("retail.phone")}
      </label>
      <input
        id="ph"
        inputMode="tel"
        autoComplete="off"
        value={phone}
        onChange={(e) => (setPhone(e.target.value), setConfirmed(false))}
        placeholder="98765 43210"
        className="mt-1 min-h-12 w-full rounded-xl border border-line bg-bg px-3 text-lg font-bold"
      />
      {phone && !e164 && <p className="mt-1 text-[13px] font-bold text-danger">{t("retail.phoneInvalid")}</p>}
      {e164 && (
        <label className="mt-2 flex min-h-11 items-start gap-3 font-bold">
          <input type="checkbox" className="mt-1 size-5 accent-[var(--color-ink)]" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          {t("retail.confirmNumber", { number: maskPhone(e164) })}
        </label>
      )}
      <details className="mt-3 rounded-xl border border-line bg-bg p-3">
        <summary className="cursor-pointer font-bold">{t("retail.preview")}</summary>
        <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap font-[inherit] text-[13px]">{message}</pre>
      </details>
      <p className="mt-3 text-[13px] text-ink-2">{t("retail.noAutoSend")}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <a
          aria-disabled={!(agree && e164 && confirmed)}
          href={agree && e164 && confirmed ? waLink(e164, message) : undefined}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            e.preventDefault();
            if (!(agree && e164 && confirmed)) return;
            window.open(waLink(e164, message), "_blank", "noopener,noreferrer");
            setPhone("");
            setConfirmed(false);
            onOpened();
          }}
          className={`pressable flex min-h-14 items-center justify-center gap-2 rounded-xl border px-4 text-lg font-extrabold ${agree && e164 && confirmed ? "border-primary bg-primary text-on-primary" : "cursor-not-allowed border-line bg-muted text-ink-3"}`}
        >
          {t("retail.openWhatsApp")} <IconExternal size={16} />
        </a>
        <Button variant="secondary" onClick={onCancel}>
          {t("retail.cancel")}
        </Button>
      </div>
    </section>
  );
}
