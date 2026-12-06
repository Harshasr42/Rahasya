"use client";
// Bill insights on the retail summary: one tap asks for an AI summary written ONLY from deterministic facts; every
// insight is validated (src/retail/billInsights.ts). If the AI is unavailable or fails validation, the deterministic
// template is shown and labelled. Kannada AI text is marked "pending native review".
import { useMemo, useState } from "react";
import { Button, Skeleton, StatusPill } from "./ui";
import { IconCheck } from "./icons";
import { t } from "@/lib/i18n";
import { billFacts, type BillFact } from "@/retail/billFacts";
import { templateSummary, type BillSummary } from "@/retail/billInsights";
import type { Line } from "@/retail/basket";

type State = { k: "idle" } | { k: "loading" } | { k: "done"; s: BillSummary };

export function BillInsights({ lines, sample }: { lines: Line[]; sample: boolean }) {
  const facts = useMemo(() => billFacts(lines), [lines]);
  const [state, setState] = useState<State>({ k: "idle" });
  const [kn, setKn] = useState(false);
  const byId = new Map(facts.map((f) => [f.id, f]));

  async function run() {
    if (sample) return setState({ k: "done", s: templateSummary(facts, "ai_unavailable") });
    setState({ k: "loading" });
    try {
      const res = await fetch("/api/ai/bill-summary", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ facts }) });
      const body = (await res.json().catch(() => null)) as { summary?: BillSummary } | null;
      setState({ k: "done", s: res.ok && body?.summary ? body.summary : templateSummary(facts, "ai_unavailable") });
    } catch {
      setState({ k: "done", s: templateSummary(facts, "ai_unavailable") });
    }
  }

  if (!facts.some((f) => f.kind === "item_amount")) return null;
  return (
    <section aria-labelledby="ins-h" className="mt-5 rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-soft)]">
      <h2 id="ins-h" className="text-lg font-extrabold">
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
