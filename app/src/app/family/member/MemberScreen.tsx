"use client";
// Individual Member Profile — ported from the approved Stitch screen (individual_member_profile/code.html).
// Progress is against this member's own reference, from logged food only. Product checks are not intake.
import { decimalInput } from "@/lib/inputRules";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import Decimal from "decimal.js";
import { Header, Page, Sym } from "@/components/ui";
import { Banner, SK } from "@/components/stitchKit";
import { FamilyPill, MemberAvatar } from "@/components/FamilyParts";
import { FoodEntries } from "@/components/FoodEntries";
import { useApp } from "@/components/AppState";
import { t } from "@/lib/i18n";
import { keyOf, useRecents } from "@/lib/recents";
import { liveMembers, setReference, useFamily } from "@/family/store";
import { localDay, type Member, type TrackedNutrient } from "@/family/model";
import { dayTotals, entriesOn, type DayTotal } from "@/family/totals";
import { amountText, focusOf, totalParts } from "@/family/focus";
import { familyStatus } from "@/nutrition/familyStatus";
import { resolveReference } from "@/nutrition/references";

const s = (k: string) => t(`stitch.individualMemberProfile.${k}`);

const BREAKDOWN: TrackedNutrient[] = ["total_sugars", "added_sugars", "sodium", "protein", "saturated_fat", "fibre"];

const shownText = (id: TrackedNutrient, total: DayTotal) => {
  const p = totalParts(total);
  if (total.entries === 0) return amountText(id, "0"); // nothing logged: the sum of nothing, not a missing value
  return p.value === null ? "—" : p.partial ? t("fam.atLeast", { amount: amountText(id, p.value) }) : amountText(id, p.value);
};

function Overview({ m, total, id }: { m: Member; total: DayTotal; id: TrackedNutrient }) {
  const ref = resolveReference(m, id);
  const st = familyStatus(total, ref);
  const remaining = ref && total.value !== null ? Decimal.max(0, new Decimal(ref.value).minus(total.value)).toString() : null;
  return (
    <section aria-labelledby="overview-title">
      <article className="bg-primary-container border border-sage-green rounded-xl p-gutter-lg flex flex-col gap-gutter-md">
        <header className="flex items-center justify-between gap-gutter-sm">
          <div>
            <h2 id="overview-title" className="font-headline text-title-lg text-on-primary-container">{s("overviewTitle")}</h2>
            <p className="font-body text-body-sm text-on-primary-container">
              {ref ? `${t(`fam.refLabel.${ref.label}`)}: ${amountText(id, ref.value)} ${t(`nutrient.${id}`)}` : t("p4.noTargetFor", { nutrient: t(`nutrient.${id}`) })}
            </p>
          </div>
          {ref && total.entries > 0 && <FamilyPill status={st.status} n={total.missing} className="!bg-surface-container-lowest !text-on-surface shrink-0" />}
        </header>
        {total.entries > 0 ? (
          <div className="flex flex-col gap-gutter-sm">
            <div className="grid grid-cols-2 gap-gutter-sm">
              {[
                [s("loggedLabel"), shownText(id, total)],
                [s("remainingLabel"), remaining === null ? "—" : amountText(id, remaining)],
              ].map(([label, value]) => (
                <div key={label} className="bg-surface-container-lowest rounded-md p-gutter-md flex flex-col gap-gutter-xs">
                  <span className="font-body text-body-sm text-on-surface-variant">{label}</span>
                  <span className="font-headline text-title-lg text-on-surface tabular-nums">{value}</span>
                </div>
              ))}
            </div>
            <div className="w-full h-2.5 rounded-full bg-surface-container-lowest overflow-hidden" aria-hidden="true">
              <div className={`h-full rounded-full ${st.status === "over" ? "bg-error" : "bg-primary"}`} style={{ width: `${st.fill * 100}%` }} />
            </div>
          </div>
        ) : (
          <div className="bg-surface-container-lowest rounded-md p-gutter-md text-center flex flex-col gap-gutter-xs">
            <p className="font-label text-label-lg text-on-surface">{s("noLogsOverviewTitle")}</p>
            <p className="font-body text-body-sm text-on-surface-variant">{s("noLogsOverviewBody")}</p>
          </div>
        )}
        <p className="font-body text-body-sm text-on-primary-container">{s("overviewAccuracyNote")}</p>
      </article>
    </section>
  );
}

function Row({ m, id, total }: { m: Member; id: TrackedNutrient; total: DayTotal }) {
  const ref = resolveReference(m, id);
  const st = familyStatus(total, ref);
  const value = `${shownText(id, total)}${ref ? ` / ${amountText(id, ref.value)}` : ""}${st.percent && total.entries > 0 ? ` (${Math.round(Number(st.percent))}%)` : ""}`;
  const note = total.missing > 0 ? t("fam.status.incomplete", { n: total.missing }) : ref ? t(`fam.status.${st.status}`, { n: 0 }) : t("fam.status.no_reference");
  return (
    <div className="flex flex-col gap-gutter-xs pb-gutter-sm border-b border-outline-variant last:border-0 last:pb-0">
      <div className="flex items-center justify-between gap-gutter-sm">
        <span className="font-label text-label-lg text-on-surface">{t(`nutrient.${id}`)}</span>
        <span className="font-label text-label-md text-on-surface tabular-nums text-right">{value}</span>
      </div>
      {ref && (
        <div className="w-full h-2 rounded-full bg-surface-container-low overflow-hidden" aria-hidden="true">
          <div className={`h-full rounded-full ${st.status === "over" ? "bg-error" : st.status === "caution" ? "bg-muted-amber" : "bg-primary"}`} style={{ width: `${st.fill * 100}%` }} />
        </div>
      )}
      <p className="font-body text-body-sm text-on-surface-variant">{note}</p>
    </div>
  );
}

function Preferences({ m, id }: { m: Member; id: TrackedNutrient }) {
  const own = m.references.find((r) => r.nutrientId === id);
  const mg = id === "sodium";
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(own ? new Decimal(own.value).mul(mg ? 1000 : 1).toString() : "");
  const [error, setError] = useState<string | null>(null);
  const avoid = [...m.allergens.map((a) => t(`fam.allergen.${a}`)), ...(m.otherAvoid ?? [])].join(", ");

  async function save() {
    try {
      if (value.trim() === "") {
        if (!own) return setError(t("fam.form.emptyTarget", { nutrient: t(`nutrient.${id}`) }));
        await setReference(m.id, { nutrientId: id, remove: true });
      } else {
        if (!/^\d{1,5}(\.\d{1,3})?$/.test(value) || Number(value) <= 0) return setError(t("fam.form.badNumber", { nutrient: t(`nutrient.${id}`) }));
        await setReference(m.id, {
          nutrientId: id,
          type: id === "protein" || id === "fibre" ? "recommended_intake" : id === "energy" ? "estimated_requirement" : "personal_limit",
          value: mg ? new Decimal(value).div(1000).toString() : value,
          origin: own?.origin ?? "self",
          setAt: new Date().toISOString(),
        });
      }
      setError(null);
      setOpen(false);
    } catch {
      setError(t("fam.form.saveFailed"));
    }
  }

  return (
    <section aria-labelledby="prefs-heading" className="flex flex-col gap-gutter-md">
      <div className="flex items-center justify-between gap-gutter-sm">
        <h2 id="prefs-heading" className="font-headline text-headline-md text-on-surface">{s("prefsHeading")}</h2>
        <button type="button" aria-expanded={open} className="font-label text-label-md text-primary hover:underline" onClick={() => setOpen(!open)}>{s("editGoalsBtn")}</button>
      </div>
      <article className={`${SK.card} flex flex-col gap-gutter-md`}>
        <dl className="grid grid-cols-2 gap-gutter-md">
          {[
            [s("prefFocusLabel"), m.healthNotes.length ? m.healthNotes.map((n) => t(`fam.note.${n}`)).join(", ") : t("p4.noneAdded")],
            [s("prefDietLabel"), t(`fam.diet.${m.diet}`)],
            [s("prefAllergyLabel"), avoid || t("p4.noneAdded")],
            [s("prefLangLabel"), "English / ಕನ್ನಡ"],
          ].map(([label, v]) => (
            <div key={label} className="flex flex-col gap-gutter-xs">
              <dt className="font-body text-body-sm text-on-surface-variant">{label}</dt>
              <dd className="font-label text-label-lg text-on-surface break-words">{v}</dd>
            </div>
          ))}
        </dl>
        {open && (
          <div className="pt-gutter-md border-t border-outline-variant flex flex-col gap-gutter-sm">
            <label className="font-label text-label-md text-on-surface" htmlFor="editTarget">
              {s("editTargetLabel")} · {t(`nutrient.${id}`)} ({mg ? "mg" : id === "energy" ? "kcal" : "g"})
            </label>
            <div className="flex items-center gap-gutter-sm">
              <input id="editTarget" inputMode="decimal" value={value} onChange={(e) => setValue((e.target.value.startsWith("-") ? "-" : "") + decimalInput(e.target.value, 6, 2))} className="w-28 rounded-md border border-outline-variant bg-surface px-gutter-sm py-gutter-xs font-body text-body-md text-on-surface tabular-nums" />
              <button type="button" onClick={() => void save()} className="px-gutter-md py-gutter-xs rounded-full bg-primary text-on-primary font-label text-label-md">{s("saveTargetBtn")}</button>
            </div>
            {error && <p role="alert" className="font-body text-body-sm text-error">{error}</p>}
          </div>
        )}
        <p className="font-body text-body-sm text-on-surface-variant pt-gutter-xs border-t border-outline-variant">{s("prefsDisclaimer")}</p>
      </article>
    </section>
  );
}

export function MemberScreen() {
  const id = useSearchParams().get("id") ?? "";
  const fam = useFamily();
  const members = liveMembers(fam);
  const m = members.find((x) => x.id === id) ?? null;
  const recents = useRecents();
  const { ready, data, update } = useApp();
  // The member being viewed is the member the next check or log is for.
  useEffect(() => {
    if (ready && m && data.checkingFor !== m.id) update({ checkingFor: m.id });
  }, [ready, m?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const header = <Header title={s("headerTitle")} back={{ href: "/family", label: t("tabs.family") }} />;
  if (!fam.ready)
    return (
      <>
        {header}
        <Page>
          <span className="skeleton block h-64 rounded-xl" aria-busy="true" />
        </Page>
      </>
    );
  if (!m)
    return (
      <>
        {header}
        <Page>
          <Banner tone="warning" icon="info" title={t("fam.memberGone")} actions={<Link href="/family" className={SK.pillPrimary}>{t("fam.backToFamily")}</Link>} />
        </Page>
      </>
    );

  const day = localDay();
  const totals = dayTotals(fam.entries, m.id, day);
  const focus = focusOf(m);
  const todays = entriesOn(fam.entries, m.id, day);
  const rows = [...BREAKDOWN, ...(["energy", "trans_fat"] as const).filter((n) => resolveReference(m, n))];
  const checks = recents.filter((r) => r.for === m.id).slice(0, 4);
  const meta = [m.age != null ? t("p4.years", { n: m.age }) : m.ageBand !== "unknown" ? t(`fam.age.${m.ageBand}`) : null, m.diet !== "unspecified" ? t(`fam.diet.${m.diet}`) : null].filter(Boolean).join(" · ");

  return (
    <>
      {header}
      <Page>
        <nav className="flex items-center gap-gutter-sm overflow-x-auto pb-gutter-xs" aria-label={t("p4.switchMember")}>
          {members.map((x) => (
            <Link
              key={x.id}
              href={`/family/member?id=${encodeURIComponent(x.id)}`}
              replace
              aria-current={x.id === m.id ? "page" : undefined}
              className={`px-gutter-md py-gutter-xs rounded-full font-label text-label-md shrink-0 ${x.id === m.id ? "bg-primary text-on-primary" : "bg-surface-container-lowest border border-outline-variant text-on-surface"}`}
            >
              {x.name}
            </Link>
          ))}
        </nav>

        <section aria-labelledby="profile-name">
          <article className={`${SK.card} flex flex-col gap-gutter-md`}>
            <div className="flex items-start justify-between gap-gutter-md">
              <div className="flex items-center gap-gutter-md min-w-0">
                <MemberAvatar m={m} size="xl" />
                <div className="min-w-0 flex flex-col gap-gutter-xs">
                  <h2 id="profile-name" className="font-display text-headline-md text-on-surface break-words">{m.name}</h2>
                  {meta && <p className="font-body text-body-sm text-on-surface-variant">{meta}</p>}
                  {m.healthNotes[0] && (
                    <span className="inline-flex items-center gap-gutter-xs self-start px-gutter-sm py-gutter-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-sm">
                      {t("p4.focus", { focus: t(`fam.note.${m.healthNotes[0]}`) })}
                    </span>
                  )}
                </div>
              </div>
              <Link href={`/family/add?id=${encodeURIComponent(m.id)}`} className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full border border-outline-variant bg-surface-container-lowest text-on-surface font-label text-label-md hover:bg-surface-container-low shrink-0">
                <Sym name="edit" className="text-[16px]" />
                <span>{s("editBtn")}</span>
              </Link>
            </div>
          </article>
        </section>

        <Overview m={m} total={totals[focus]} id={focus} />

        <section aria-labelledby="breakdown-heading" className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-sm">
            <div>
              <h2 id="breakdown-heading" className="font-headline text-headline-md text-on-surface">{s("breakdownHeading")}</h2>
              <p className="font-body text-body-sm text-on-surface-variant">{s("breakdownSub")}</p>
            </div>
            <Link href={`/tracking?member=${encodeURIComponent(m.id)}`} className="font-label text-label-md text-primary hover:underline shrink-0">{s("viewHistory")}</Link>
          </div>
          <article className={`${SK.card} flex flex-col gap-gutter-md`}>
            {rows.map((n) => (
              <Row key={n} m={m} id={n} total={totals[n]} />
            ))}
            <p className="font-body text-body-sm text-on-surface-variant">{t("fam.colourNote")} {t("fam.notMedical")}</p>
          </article>
        </section>

        <section aria-labelledby="foodlog-heading" className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-sm">
            <div>
              <h2 id="foodlog-heading" className="font-headline text-headline-md text-on-surface">{s("foodLogHeading")}</h2>
              <p className="font-body text-body-sm text-on-surface-variant">{s("foodLogSub")}</p>
            </div>
            <Link href={`/log?member=${encodeURIComponent(m.id)}`} className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-primary text-on-primary font-label text-label-md hover:opacity-90 shrink-0">
              <Sym name="add" className="text-[16px]" />
              <span>{s("addFoodBtn")}</span>
            </Link>
          </div>
          {todays.length === 0 && <p className="font-body text-body-sm text-on-surface-variant">{t("p4.noFoodToday")}</p>}
          <FoodEntries key={m.id} entries={todays} />
        </section>

        <section aria-labelledby="checks-heading" className="flex flex-col gap-gutter-md">
          <div>
            <h2 id="checks-heading" className="font-headline text-headline-md text-on-surface">{s("checksHeading")}</h2>
            <p className="font-body text-body-sm text-on-surface-variant">{s("checksSub")}</p>
          </div>
          {checks.length === 0 && <p className="font-body text-body-sm text-on-surface-variant">{t("p4.noChecks")}</p>}
          <div className="flex flex-col gap-gutter-sm">
            {checks.map((r) => (
              <Link key={keyOf(r)} href={`/product?open=${encodeURIComponent(keyOf(r))}`} className="bg-surface-container-lowest border border-outline-variant rounded-lg p-gutter-md flex items-center gap-gutter-md hover:border-sage-green">
                <span className="w-14 h-14 rounded-md bg-surface-container-low flex items-center justify-center shrink-0">
                  <Sym name="inventory_2" className="text-on-surface-variant text-[28px]" />
                </span>
                <span className="min-w-0">
                  <span className="block font-headline text-title-md text-on-surface break-words">{r.label}</span>
                  <span className="block font-body text-body-sm text-on-surface-variant">{t("stitchx.notLogged")}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>

        <Preferences key={`${m.id}:${focus}`} m={m} id={focus} />
      </Page>
    </>
  );
}
