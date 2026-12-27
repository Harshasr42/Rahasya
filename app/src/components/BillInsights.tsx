"use client";
// Bill insights on the retail summary: one tap asks for an AI summary written ONLY from deterministic facts; every
// insight is validated (src/retail/billInsights.ts). If the AI is unavailable or fails validation, the deterministic
// template is shown and labelled. Kannada AI text is marked "pending native review".
import { apiUrl } from "@/lib/apiUrl";
import { bearer } from "@/lib/browser";
import { isNativeApp, saveFile } from "@/lib/saveFile";
import { useMemo, useState } from "react";
import { makeLink, type LinkResult } from "@/lib/shareLinksClient";
import { Button, Skeleton, StatusPill } from "./ui";
import { IconCheck } from "./icons";
import { t } from "@/lib/i18n";
import { billFacts, cardFacts, type BillFact } from "@/retail/billFacts";
import { templateSummary, type BillSummary } from "@/retail/billInsights";
import type { Line } from "@/retail/basket";

type State = { k: "idle" } | { k: "loading" } | { k: "done"; s: BillSummary };

export function BillInsights({ lines, sample, store }: { lines: Line[]; sample: boolean; store: string }) {
  const facts = useMemo(() => billFacts(lines), [lines]);
  const [state, setState] = useState<State>({ k: "idle" });
  const [kn, setKn] = useState(false);
  const [card, setCard] = useState<"idle" | "making" | "shared" | "downloaded" | "failed">("idle");
  const [link, setLink] = useState<LinkResult | null>(null);

  /** PNG summary card: the device's share sheet where files can be shared (the user picks the app), else a download. */
  async function shareCard() {
    setCard("making");
    try {
      const res = await fetch(apiUrl("/api/bill-card"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ store, facts: cardFacts(facts) }) });
      if (!res.ok) throw new Error("card");
      const file = new File([await res.blob()], "rahasya-bill-summary.png", { type: "image/png" });
      if (!isNativeApp() && typeof navigator !== "undefined" && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: t("bill.shareTitle") });
        setCard("shared");
      } else if (await saveFile(file.name, file, t("bill.shareTitle"))) {
        setCard(isNativeApp() ? "shared" : "downloaded");
      } else setCard("idle"); // the share sheet was closed
    } catch (e) {
      setCard((e as Error).name === "AbortError" ? "idle" : "failed"); // the user closed the share sheet
    }
  }
  const byId = new Map(facts.map((f) => [f.id, f]));

  async function run() {
    if (sample) return setState({ k: "done", s: templateSummary(facts, "ai_unavailable") });
    setState({ k: "loading" });
    try {
      const res = await fetch(apiUrl("/api/ai/bill-summary"), { method: "POST", headers: { "Content-Type": "application/json", ...(await bearer()) }, body: JSON.stringify({ facts }) });
      const body = (await res.json().catch(() => null)) as { summary?: BillSummary } | null;
      setState({ k: "done", s: res.ok && body?.summary ? body.summary : templateSummary(facts, "ai_unavailable") });
    } catch {
      setState({ k: "done", s: templateSummary(facts, "ai_unavailable") });
    }
  }

  if (!facts.some((f) => f.kind === "item_amount")) return null;
  return (
    <section aria-labelledby="ins-h" className="mt-5 rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-soft)]">
      <h2 id="ins-h" className="text-lg font-semibold">
        {t("bill.title")}
      </h2>
      <p className="text-[14px] text-ink-3">{t("bill.lead")}</p>
      {state.k === "idle" && (
        <Button className="mt-3" onClick={run}>
          {t("bill.run")}
        </Button>
      )}
      {state.k === "loading" && (
        <div className="mt-3 space-y-2" aria-busy="true" role="status">
          <p className="text-[14px] font-bold">{t("bill.working")}</p>
          <Skeleton className="h-5 w-5/6" />
          <Skeleton className="h-5 w-2/3" />
        </div>
      )}
      {state.k === "done" && (
        <div className="mt-3" aria-live="polite">
          <div className="flex flex-wrap items-center gap-2">
            {state.s.source === "ai" ? (
              <StatusPill tone="info" icon={<IconCheck size={13} />}>
                {t("bill.aiChecked")}
              </StatusPill>
            ) : (
              <StatusPill tone="neutral">{t(state.s.templateReason === "too_few_valid" ? "bill.templateInvalid" : "bill.template")}</StatusPill>
            )}
            {state.s.source === "ai" && state.s.insights.some((i) => i.text_kn) && (
              <button type="button" onClick={() => setKn(!kn)} aria-pressed={kn} className="pressable min-h-11 rounded-full border border-line-strong px-3 text-[14px] font-bold">
                {kn ? "English" : "ಕನ್ನಡ"}
              </button>
            )}
          </div>
          {kn && <p className="mt-1 text-[13px] text-ink-3">{t("bill.knPending")}</p>}
          <ul className="mt-2 space-y-2">
            {state.s.insights.map((i, n) => (
              <li key={n} className="rounded-xl bg-muted p-3">
                <p className="text-[15px]">{kn && i.text_kn ? i.text_kn : i.text_en}</p>
                <p className="mt-1 text-[12px] text-ink-3">
                  {t("bill.from")} {i.fact_ids.map((id) => factShort(byId.get(id))).filter(Boolean).join(" · ")}
                </p>
              </li>
            ))}
          </ul>
          {state.s.dropped.length > 0 && <p className="mt-2 text-[13px] text-ink-3">{t("bill.dropped", { n: state.s.dropped.length })}</p>}
          <Button variant="secondary" className="mt-3" onClick={shareCard} disabled={card === "making" || sample}>
            {t(card === "making" ? "bill.making" : "bill.share")}
          </Button>
          {sample && <p className="mt-1 text-[13px] text-ink-3">{t("bill.shareLive")}</p>}
          {card !== "idle" && card !== "making" && (
            <p role="status" className="mt-1 text-[14px] font-bold text-ink-2">
              {t(`bill.card.${card}`)}
            </p>
          )}
          {!sample && (card === "downloaded" || card === "failed") && (
            <div className="mt-2">
              <Button
                variant="secondary"
                onClick={async () => {
                  const r = await makeLink({ store, facts: cardFacts(facts) }, store);
                  if (r.ok) await navigator.clipboard?.writeText(r.url).catch(() => undefined);
                  setLink(r);
                }}
              >
                {t("bill.link")}
              </Button>
              <p className="mt-1 text-[13px] text-ink-3">{t("bill.linkNote")}</p>
              {link && (
                <p role="status" className="mt-1 break-all text-[14px]">
                  {link.ok ? (
                    <>
                      {t("bill.linkMade")} <a className="font-bold text-primary-ink underline" href={link.url}>{link.url}</a>
                    </>
                  ) : (
                    t(`bill.linkFail.${link.reason}`)
                  )}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function factShort(f: BillFact | undefined): string {
  if (!f) return "";
  if (f.kind === "item_amount") return `${f.item} ${f.display}`;
  if (f.kind === "basket_total") return `${t("bill.total")} ${f.display}`;
  return f.item;
}
