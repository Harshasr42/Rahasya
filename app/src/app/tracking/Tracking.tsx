"use client";
// Daily Nutrition Tracking — ported from the approved Stitch screen (daily_nutrition_tracking/code.html). Every number
// comes from logged food through family/totals (the same totals Home and Family use). Targets are per member, so the
// all-members view shows amounts only. A missing value makes a total "at least", never a smaller number or 0.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { LangChip, Page, Sym } from "@/components/ui";
import { SK } from "@/components/stitchKit";
import { FamilyPill, MemberAvatar } from "@/components/FamilyParts";
import { FoodEntries } from "@/components/FoodEntries";
import { useApp } from "@/components/AppState";
import { currentLang, t } from "@/lib/i18n";
import { liveMembers, useFamily } from "@/family/store";
import { lastDays, localDay, type LogEntry, type Member, type TrackedNutrient } from "@/family/model";
import { averageOfComplete, dayTotals, entriesOn, trend, type DayTotal } from "@/family/totals";
import { amountText, focusOf, totalParts } from "@/family/focus";
import { observations } from "@/family/observations";
import { familyStatus } from "@/nutrition/familyStatus";
import { resolveReference } from "@/nutrition/references";

const s = (k: string) => t(`stitch.dailyNutritionTracking.${k}`);
const SHOWN: TrackedNutrient[] = ["total_sugars", "added_sugars", "sodium", "protein", "saturated_fat", "fibre"];
const TRENDS: TrackedNutrient[] = ["total_sugars", "added_sugars", "protein", "sodium", "saturated_fat", "fibre", "energy"];

const locale = () => (currentLang() === "kn" ? "kn-IN" : "en-IN");
const dateOf = (day: string) => new Date(`${day}T12:00:00`);
const shift = (day: string, by: number) => {
  const d = dateOf(day);
  d.setDate(d.getDate() + by);
  return localDay(d);
};
const totalText = (id: TrackedNutrient, x: DayTotal) => {
  const p = totalParts(x);
  return p.value === null ? "—" : p.partial ? t("fam.atLeast", { amount: amountText(id, p.value) }) : amountText(id, p.value);
};

function Progress({ member, totals }: { member: Member | null; totals: Record<TrackedNutrient, DayTotal> }) {
  return (
    <section className={SK.section}>
      <div>
        <h2 className={SK.h2}>{s("progressTitle")}</h2>
        <p className="font-body text-body-sm text-on-surface-variant">{s(member ? "progressSubMember" : "progressSubAll")}</p>
      </div>
      <article className={`${SK.card} flex flex-col gap-gutter-md`}>
        {SHOWN.map((id) => {
          const x = totals[id];
          const ref = member ? resolveReference(member, id) : null;
          const st = familyStatus(x, ref);
          return (
            <div key={id} data-nutrient={id} className="flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="font-label text-label-md text-on-surface">{t(`nutrient.${id}`)}</span>
                <span className="font-body text-body-sm text-on-surface tabular-nums text-right">
                  {x.entries === 0 ? "—" : totalText(id, x)}
                  {ref ? ` / ${amountText(id, ref.value)}` : ""}
                </span>
              </div>
              {ref && (
                <div className="w-full h-2.5 rounded-full bg-surface-container-low overflow-hidden" role="progressbar" aria-label={t(`nutrient.${id}`)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(st.fill * 100)}>
                  <div className={`h-full rounded-full ${st.status === "over" ? "bg-error" : st.status === "caution" ? "bg-muted-amber" : "bg-primary"}`} style={{ width: `${st.fill * 100}%` }} />
                </div>
              )}
              {x.missing > 0 && <p className="font-body text-body-sm text-on-surface-variant">{t("fam.status.incomplete", { n: x.missing })}</p>}
              {ref && x.entries > 0 && x.missing === 0 && <p className="font-body text-body-sm text-on-surface-variant">{t(`fam.status.${st.status}`, { n: 0 })}</p>}
            </div>
          );
        })}
      </article>
    </section>
  );
}

/** Plain facts counted from the log. No advice, and nothing the entries do not show. */
function insights(entries: LogEntry[], memberId: string | null, day: string): { icon: string; text: string }[] {
  const week = lastDays(7, dateOf(day));
  const mine = week.flatMap((d) => entriesOn(entries, memberId, d));
  const out: { icon: string; text: string }[] = [];
  const counts = new Map<string, { label: string; n: number }>();
  for (const e of mine) counts.set(e.productRef, { label: e.productLabel, n: (counts.get(e.productRef)?.n ?? 0) + 1 });
  const top = [...counts.values()].sort((a, b) => b.n - a.n)[0];
  if (top && top.n > 1) out.push({ icon: "repeat", text: t("p4.insightFrequent", { food: top.label, n: top.n }) });
  const today = dayTotals(entries, memberId, day);
  const before = dayTotals(entries, memberId, shift(day, -1));
  if (today.fibre.value !== null) out.push({ icon: "data_usage", text: t("p4.insightFibre", { amount: amountText("fibre", today.fibre.value) }) });
  // Only complete days are compared: a partial total would make the difference meaningless.
  if (today.added_sugars.value !== null && before.added_sugars.value !== null) {
    const diff = Number(today.added_sugars.value) - Number(before.added_sugars.value);
    const amount = amountText("added_sugars", String(Math.abs(diff)));
    out.push({ icon: diff < 0 ? "trending_down" : diff > 0 ? "trending_up" : "trending_flat", text: t(diff < 0 ? "p4.insightLess" : diff > 0 ? "p4.insightMore" : "p4.insightSame", { amount }) });
  }
  return out;
}

/** Calm 7-day balance: one dot per day for the member's focus nutrient (grey = nothing logged). */
function BalanceDots({ entries, member, days }: { entries: LogEntry[]; member: Member; days: string[] }) {
  const focus = focusOf(member);
  const ref = resolveReference(member, focus);
  return (
    <ul className="flex justify-between" aria-label={t(`nutrient.${focus}`)}>
      {days.map((d) => {
        const x = dayTotals(entries, member.id, d)[focus];
        const st = x.entries === 0 ? null : familyStatus(x, ref).status;
        const tone = st === null ? "bg-black/10" : st === "over" ? "bg-error" : st === "caution" ? "bg-muted-amber" : "bg-primary";
        return (
          <li key={d} className="flex-1 flex justify-center">
            <span className={`size-3 rounded-full ${tone}`} title={st === null ? t("p4.nothingLogged") : t(`fam.status.${st}`, { n: 0 })} />
          </li>
        );
      })}
    </ul>
  );
}

function History({ entries, memberId, member, day, onPick }: { entries: LogEntry[]; memberId: string | null; member: Member | null; day: string; onPick: (day: string) => void }) {
  const [range, setRange] = useState<1 | 7 | 30>(7);
  const [id, setId] = useState<TrackedNutrient>("total_sugars");
  const points = trend(entries, memberId, lastDays(range, dateOf(day)), id);
  const max = Math.max(...points.map((p) => Number(p.value ?? 0)), 0);
  const average = averageOfComplete(points);
  const number = (v: string) => amountText(id, v).replace(/ (g|mg|kcal)$/, "");
  return (
    <section className={SK.section} aria-labelledby="history-heading">
      <div className={SK.head}>
        <h2 id="history-heading" className={SK.h2}>{s("historyTitle")}</h2>
        <div className="inline-flex rounded-full bg-black/[0.04] p-1" role="tablist">
          {([1, 7, 30] as const).map((n) => (
            <button key={n} type="button" role="tab" aria-selected={range === n} onClick={() => setRange(n)} className={`min-h-9 px-gutter-md rounded-full font-label text-label-sm transition-colors duration-state-change ${range === n ? "bg-white shadow-sm text-on-surface" : "text-on-surface-variant"}`}>
              {s(n === 1 ? "dayTab" : n === 7 ? "weeklyTab" : "monthlyTab")}
            </button>
          ))}
        </div>
      </div>
      <article className={`${SK.card} flex flex-col gap-gutter-md`}>
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <span className="font-label text-label-md text-on-surface">{s("chartSugarLabel")}</span>
          <select aria-label={t("p4.chartNutrient")} value={id} onChange={(e) => setId(e.target.value as TrackedNutrient)} className="rounded-full border border-outline-variant bg-surface-container-low px-gutter-md py-gutter-xs font-label text-label-sm text-on-surface">
            {TRENDS.map((n) => (
              <option key={n} value={n}>{t(`nutrient.${n}`)} ({n === "sodium" ? "mg" : n === "energy" ? "kcal" : "g"})</option>
            ))}
          </select>
        </div>
        <ul className={`flex items-end h-32 border-b border-outline-variant ${range !== 30 ? "gap-gutter-sm" : "gap-px"}`}>
          {points.map((p, i) => {
            const label = `${dateOf(p.day).toLocaleDateString(locale(), { day: "numeric", month: "short" })}: ${p.entries === 0 ? t("p4.nothingLogged") : p.value === null ? t("p4.unavailable") : p.partial ? t("fam.atLeast", { amount: amountText(id, p.value) }) : amountText(id, p.value)}`;
            return (
              <li key={p.day} className="flex-1 min-w-0 h-full">
                <button type="button" title={label} aria-pressed={p.day === day} onClick={() => onPick(p.day)} className={`w-full h-full flex flex-col items-center justify-end gap-gutter-xs rounded-t-md ${p.day === day ? "bg-primary-container/60" : "hover:bg-surface-container-low"}`}>
                <span className="sr-only">{label}</span>
                {range !== 30 && <span aria-hidden="true" className="font-body text-body-sm text-on-surface-variant tabular-nums">{p.value === null ? "—" : `${number(p.value)}${p.partial ? "+" : ""}`}</span>}
                <span
                  aria-hidden="true"
                  className={`w-full rounded-t-full ${i === points.length - 1 ? "bg-primary" : "bg-sage-green"} ${p.partial ? "opacity-60" : ""}`}
                  style={{ height: p.value === null || max === 0 ? 0 : `${Math.max(3, (Number(p.value) / max) * 70)}%` }}
                />
                </button>
              </li>
            );
          })}
        </ul>
        <div aria-hidden="true" className="flex justify-between font-body text-body-sm text-on-surface-variant">
          {range !== 30 ? (
            points.map((p) => (
              <span key={p.day} className="flex-1 text-center">{dateOf(p.day).toLocaleDateString(locale(), { weekday: "short" })}</span>
            ))
          ) : (
            <>
              <span>{dateOf(points[0].day).toLocaleDateString(locale(), { day: "numeric", month: "short" })}</span>
              <span>{dateOf(day).toLocaleDateString(locale(), { day: "numeric", month: "short" })}</span>
            </>
          )}
        </div>
        {range === 7 && member && <BalanceDots entries={entries} member={member} days={points.map((p) => p.day)} />}
        <p className="font-body text-body-sm text-on-surface-variant">
          {average ? t("p4.average", { amount: amountText(id, average.value), n: average.days }) : t("p4.noAverage")} {t("p4.partialKey")}
        </p>
        <p className="font-body text-body-sm text-on-surface-variant">{s("historyNote")}</p>
      </article>
    </section>
  );
}

export function Tracking() {
  const params = useSearchParams();
  const fam = useFamily();
  const members = liveMembers(fam);
  const { update } = useApp();
  const [filter, setFilter] = useState<string | null>(params.get("member"));
  const [picked, setPicked] = useState<string | null>(null);
  // Next prerenders this page without a clock: "today" exists only once the on-device store has loaded.
  const today = fam.ready ? localDay() : "";
  const day = picked ?? today;
  const member = members.find((m) => m.id === filter) ?? null;
  const memberId = member?.id ?? null;
  useEffect(() => {
    window.scrollTo(0, 0); // braces: newer Chromium returns a Promise, which must not become the cleanup
  }, []);

  const todays = day ? entriesOn(fam.entries, memberId, day) : [];
  const totals = dayTotals(fam.entries, memberId, day);
  const known = SHOWN.filter((id) => totals[id].knownPart !== null).length;
  const facts = day ? insights(fam.entries, memberId, day) : [];
  const dayLabel = day ? `${day === today ? `${t("stitchx.today")}, ` : ""}${dateOf(day).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" })}` : "";
  const nameOf = (id: string) => members.find((m) => m.id === id)?.name;

  function choose(id: string | null) {
    setFilter(id);
    if (id) update({ checkingFor: id });
  }
  const filterChip = (on: boolean) => `shrink-0 inline-flex items-center gap-gutter-xs py-gutter-xs rounded-full font-label text-label-sm ${on ? "bg-primary text-on-primary px-gutter-md" : "bg-surface-container-lowest border border-outline-variant text-on-surface px-gutter-sm"}`;

  return (
    <>
      <header className="sticky top-inset z-30 bg-surface border-b border-outline-variant px-page-margin py-gutter-md flex flex-col gap-gutter-sm">
        <div className="flex items-start justify-between gap-gutter-sm">
          <div className="min-w-0">
            <h1 className="font-headline text-title-lg text-on-surface">{s("headerTitle")}</h1>
            <p className="font-body text-body-sm text-on-surface-variant">{s("headerSub")}</p>
          </div>
          <LangChip className="shrink-0" />
        </div>
        <div className="flex items-center justify-between gap-gutter-sm bg-surface-container-lowest border border-outline-variant rounded-full px-gutter-sm py-gutter-xs">
          <button type="button" aria-label={t("p4.previousDay")} disabled={!day} onClick={() => setPicked(shift(day, -1))} className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface hover:bg-surface-container-low">
            <Sym name="chevron_left" className="text-[18px]" />
          </button>
          <span className="inline-flex items-center gap-gutter-xs" aria-live="polite">
            <Sym name="calendar_today" className="text-[16px] text-primary" />
            <span className="font-label text-label-md text-on-surface tabular-nums">{dayLabel}</span>
          </span>
          <button type="button" aria-label={t("p4.nextDay")} disabled={!day || day >= today} onClick={() => setPicked(shift(day, 1))} className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface hover:bg-surface-container-low disabled:opacity-40">
            <Sym name="chevron_right" className="text-[18px]" />
          </button>
        </div>
        <div className="flex items-center gap-gutter-xs overflow-x-auto pb-1" role="group" aria-label={t("p4.switchMember")}>
          <button type="button" aria-pressed={!member} onClick={() => choose(null)} className={filterChip(!member)}>{s("allMembers")}</button>
          {members.map((m) => (
            <button key={m.id} type="button" aria-pressed={m.id === memberId} onClick={() => choose(m.id)} className={filterChip(m.id === memberId)}>
              <MemberAvatar m={m} size="sm" />
              {m.name}
            </button>
          ))}
        </div>
      </header>

      <Page pad={184}>
        {!fam.ready ? (
          <div className="flex flex-col gap-gutter-md" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <span key={i} className="skeleton block h-24 rounded-xl" />
            ))}
          </div>
        ) : members.length === 0 ? (
          <section className={`${SK.card} flex flex-col items-center text-center gap-gutter-sm`}>
            <h2 className="font-headline text-title-md text-on-surface">{t("fam.emptyTitle")}</h2>
            <p className="font-body text-body-sm text-on-surface-variant max-w-xs">{t("fam.emptyBody")}</p>
            <Link href="/family/add" className={SK.pillPrimary}>{t("stitch.familyLens.addMemberBtn")}</Link>
          </section>
        ) : (
          <>
            <section className={SK.section}>
              <div className={SK.head}>
                <h2 className={SK.h2}>{s("overviewTitle")}</h2>
                <span className="px-gutter-sm py-gutter-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-sm">{member?.name ?? s("scopeAll")}</span>
              </div>
              <div className="grid grid-cols-2 gap-gutter-sm">
                {[
                  { key: "statFoods", value: String(todays.length) },
                  { key: "statEnergy", value: todays.length === 0 ? "—" : totalText("energy", totals.energy) },
                  { key: "statNutrients", value: t("p4.ofCount", { n: known, total: SHOWN.length }) },
                ].map((x) => (
                  <div key={x.key} className="bg-surface-container-lowest border border-outline-variant rounded-xl p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
                    <span className="font-body text-body-sm text-on-surface-variant">{s(x.key)}</span>
                    <span className="font-headline text-headline-md text-on-surface tabular-nums" data-stat={x.key}>{x.value}</span>
                  </div>
                ))}
                <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-gutter-md shadow-sm flex flex-col gap-gutter-xs">
                  <span className="font-body text-body-sm text-on-surface-variant">{s("statProgress")}</span>
                  {member ? (
                    <FamilyPill status={todays.length === 0 ? "none_logged" : familyStatus(totals[focusOf(member)], resolveReference(member, focusOf(member))).status} n={totals[focusOf(member)].missing} className="self-start" />
                  ) : (
                    <span className="font-label text-label-lg text-primary">{t("p4.perMember")}</span>
                  )}
                </div>
              </div>
              <div className="rounded-xl bg-surface-container-low border border-outline-variant p-gutter-md flex items-start gap-gutter-sm">
                <Sym name="fact_check" className="text-[18px] text-primary shrink-0 mt-0.5" />
                <p className="font-body text-body-sm text-on-surface-variant text-pretty">{s("scanVsLogNote")}</p>
              </div>
            </section>

            <Progress member={member} totals={totals} />

            <section className={SK.section}>
              <div className={SK.head}>
                <h2 className={SK.h2}>{day === today ? s("logTitle") : t("p4.logFor", { date: dayLabel })}</h2>
                <Link href={memberId ? `/log?member=${encodeURIComponent(memberId)}` : "/log"} className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-primary text-on-primary font-label text-label-sm hover:opacity-90 shrink-0">
                  <Sym name="add" className="text-[16px]" />
                  <span>{s("addFoodBtn")}</span>
                </Link>
              </div>
              {todays.length === 0 && (
                <div className={`${SK.card} text-center flex flex-col items-center gap-gutter-xs`}>
                  <Sym name="restaurant" className="text-[28px] text-on-surface-variant" />
                  <p className="font-headline text-title-md text-on-surface">{s("emptyLogTitle")}</p>
                  <p className="font-body text-body-sm text-on-surface-variant">{s("emptyLogBody")}</p>
                </div>
              )}
              <FoodEntries key={`${day}:${memberId}`} entries={todays} memberName={nameOf} />
            </section>

            <section className={SK.section}>
              <div>
                <h2 className={SK.h2}>{s("familySumTitle")}</h2>
                <p className="font-body text-body-sm text-on-surface-variant">{s("familySumSub")}</p>
              </div>
              <div className="grid grid-cols-2 gap-gutter-sm">
                {members.map((m) => {
                  const x = dayTotals(fam.entries, m.id, day).energy;
                  return (
                    <button key={m.id} type="button" onClick={() => (choose(m.id), window.scrollTo(0, 0))} className="text-left bg-surface-container-lowest border border-outline-variant rounded-xl p-gutter-md flex flex-col gap-gutter-xs hover:border-sage-green">
                      <span className="flex items-center gap-gutter-sm">
                        <MemberAvatar m={m} size="sm" />
                        <span className="font-headline text-title-md text-on-surface truncate">{m.name}</span>
                      </span>
                      <span className="font-body text-body-sm text-on-surface-variant tabular-nums">{t("p4.loggedCount", { n: x.entries })}{x.entries ? ` · ${totalText("energy", x)}` : ""}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className={SK.section}>
              <h2 className={SK.h2}>{s("insightsTitle")}</h2>
              <article className={`${SK.card} flex flex-col gap-gutter-md`}>
                {facts.map((f) => (
                  <div key={f.text} className="flex items-start gap-gutter-sm">
                    <span className="w-8 h-8 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
                      <Sym name={f.icon} className="text-[18px]" />
                    </span>
                    <p className="font-body text-body-sm text-on-surface text-pretty">{f.text}</p>
                  </div>
                ))}
                {member &&
                  observations(member, fam.entries, lastDays(7, dateOf(day))).map((o) => (
                    <p key={`${o.key}:${String(o.vars.nutrient ?? "")}`} className="font-body text-body-sm text-on-surface-variant">
                      {t(o.key, {
                        ...o.vars,
                        nutrient: typeof o.vars.nutrient === "string" ? t(`nutrient.${o.vars.nutrient}`) : "",
                        list: typeof o.vars.list === "string" ? o.vars.list.split(",").map((n) => t(`nutrient.${n}`)).join(", ") : "",
                      })}
                    </p>
                  ))}
                {!member && facts.length === 0 && <p className="font-body text-body-sm text-on-surface-variant">{t("p4.noInsights")}</p>}
                <p className="font-body text-body-sm text-on-surface-variant">{t("fam.notMedical")}</p>
              </article>
            </section>

            <History
              entries={fam.entries}
              memberId={memberId}
              member={member}
              day={day}
              onPick={(d) => {
                setPicked(d); // a bar opens that day: totals and foods above
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            />
          </>
        )}
        {fam.ready && !fam.persistent && <p role="note" className="font-body text-body-sm text-on-surface-variant">{t("fam.memoryOnly")}</p>}
      </Page>
    </>
  );
}
