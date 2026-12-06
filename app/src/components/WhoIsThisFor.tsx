"use client";
// "Who is this for?" — on every product. Pick a family member, their own portion, see what this portion would mean
// for their day against THEIR reference, then (only if they choose) "Add to today". Looking never logs anything.
import Link from "next/link";
import { useMemo, useState } from "react";
import Decimal from "decimal.js";
import { Button, Toast } from "./ui";
import { MemberAvatar, showAmount } from "./FamilyParts";
import { IconCheck, IconPlus, IconUsers } from "./icons";
import { t } from "@/lib/i18n";
import { addToToday, deleteEntry, liveMembers, useFamily } from "@/family/store";
import { amountsFor } from "@/family/amounts";
import { dayTotals } from "@/family/totals";
import { localDay, type TrackedNutrient } from "@/family/model";
import { familyStatus } from "@/nutrition/familyStatus";
import { resolveReference } from "@/nutrition/references";
import { defaultChip, portionChips } from "@/nutrition/portion";
import type { NutrientRecord, Portion } from "@/types/nutrition";

const SHOWN: TrackedNutrient[] = ["sodium", "total_sugars", "added_sugars", "saturated_fat", "energy", "protein"];

export function WhoIsThisFor({
  records,
  productLabel,
  productRef,
  sourceLabel,
  sample,
}: {
  records: NutrientRecord[];
  productLabel: string;
  productRef: string;
  sourceLabel: string;
  sample: boolean;
}) {
  const fam = useFamily();
  const members = liveMembers(fam);
  const [chosen, setChosen] = useState<string | null>(null);
  const [portions, setPortions] = useState<Record<string, Portion>>({});
  const [toast, setToast] = useState<string | null>(null);
  const [lastAdded, setLastAdded] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const chips = useMemo(() => portionChips(records), [records]);
  const memberId = chosen ?? members[0]?.id ?? null;
  const m = members.find((x) => x.id === memberId) ?? null;
  const portion = (memberId && portions[memberId]) || defaultChip(chips)?.portion || null;
  // Cheap and deterministic: recomputed each render rather than memoised on a derived object.
  const amounts = portion ? amountsFor(records, portion) : null;
  const today = localDay();

  if (!fam.ready) return null;
  return (
    <section id="who" aria-labelledby="who-h" className="mt-5 scroll-mt-20 rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-soft)]">
      <h2 id="who-h" className="text-lg font-extrabold">
        {t("who.title")}
      </h2>
      {members.length === 0 ? (
        <div className="mt-1">
          <p className="text-[15px] text-ink-2">{t("who.noMembers")}</p>
          <Link href="/family" className="pressable mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl px-2 font-bold text-primary hover:bg-primary-wash">
            <IconUsers size={18} /> {t("who.addFamily")}
          </Link>
        </div>
      ) : (
        <>
          <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label={t("who.pick")}>
            {members.map((x) => (
              <button
                key={x.id}
                type="button"
                role="radio"
                aria-checked={x.id === memberId}
                onClick={() => setChosen(x.id)}
                className={`pressable inline-flex min-h-11 items-center gap-2 rounded-full border py-1 pl-1 pr-3.5 font-bold ${x.id === memberId ? "border-primary bg-primary-wash text-primary-ink" : "border-line-strong bg-surface"}`}
              >
                <MemberAvatar m={x} size="sm" />
                <span className="max-w-[10rem] truncate">{x.name}</span>
              </button>
            ))}
          </div>

          {m && chips.length > 0 && portion && amounts && (
            <>
              <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label={t("who.portionFor", { name: m.name })}>
                {chips
                  .filter((c) => c.id !== "custom")
                  .map((c) => {
                    const on = JSON.stringify(c.portion) === JSON.stringify(portion);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => setPortions({ ...portions, [m.id]: c.portion })}
                        className={`pressable min-h-11 rounded-full border px-3.5 text-[14px] font-bold ${on ? "border-ink bg-ink text-bg" : "border-line-strong bg-surface"}`}
                      >
                        {t(`product.chip.${c.id}`)}
                        {c.amount && <span className="font-normal"> · {c.amount.value} {c.amount.unit}</span>}
                      </button>
                    );
                  })}
              </div>

              <ul className="mt-3 divide-y divide-line">
                {SHOWN.map((id) => {
                  const ref = resolveReference(m, id);
                  const day = dayTotals(fam.entries, m.id, today)[id];
                  const add = amounts[id].value;
                  // Hypothetical day with this portion added (Decimal; incomplete stays incomplete; missing is never 0).
                  const after = {
                    value: add !== null && (day.complete || day.entries === 0) ? new Decimal(day.value ?? "0").plus(add).toString() : null,
                    complete: add !== null && (day.complete || day.entries === 0),
                    entries: day.entries + 1,
                  };
                  const st = familyStatus(after, ref);
                  return (
                    <li key={id} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
                      <span className="font-bold">{t(`nutrient.${id}`)}</span>
                      <span className="num font-bold">{showAmount(id, add)}</span>
                      <span className="w-full text-[14px] text-ink-2">
                        {!ref
                          ? t("who.noRef")
                          : st.status === "incomplete"
                            ? t("who.incomplete")
                            : t("who.after", { status: t(`fam.status.${st.status}`, { pct: st.percent ?? "", n: "" }), pct: st.percent ?? "" })}
                      </span>
                    </li>
                  );
                })}
              </ul>

              <Button
                className="mt-3 w-full"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const e = await addToToday({ memberId: m.id, productLabel, productRef, sourceLabel, portion, records, sample });
                    setLastAdded(e.id);
                    setToast(t("who.added", { name: m.name }));
                  } catch {
                    setToast(t("fam.form.saveFailed"));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <IconPlus size={18} /> {t("who.addToToday", { name: m.name })}
              </Button>
              {lastAdded && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[15px]">
                  <span className="inline-flex items-center gap-1 font-bold text-primary-ink">
                    <IconCheck size={16} /> {t("who.addedShort")}
                  </span>
                  <span className="flex gap-1">
                    <Button
                      variant="ghost"
                      onClick={async () => {
                        await deleteEntry(lastAdded);
                        setLastAdded(null);
                      }}
                    >
                      {t("fam.undo")}
                    </Button>
                    <Link href={`/family/member?id=${encodeURIComponent(m.id)}`} className="pressable inline-flex min-h-12 items-center rounded-xl px-3 font-bold text-primary hover:bg-primary-wash">
                      {t("who.seeDay", { name: m.name })}
                    </Link>
                  </span>
                </div>
              )}
            </>
          )}
          {m && chips.length === 0 && <p className="mt-2 text-[15px] text-ink-2">{t("who.noValues")}</p>}
          <p className="mt-3 text-[13px] text-ink-3">{t("who.never")}</p>
        </>
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </section>
  );
}
