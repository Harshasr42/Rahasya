"use client";
// Family Lens — markup ported from the approved Stitch screen (family_lens/code.html), bound to the on-device family
// store. Intake is from logged food only; each card follows that member's own focus and reference.
import Link from "next/link";
import { useEffect, useState } from "react";
import { Expander, Page, Sym } from "@/components/ui";
import { SK } from "@/components/stitchKit";
import { FamilyPill, HouseholdHeader, householdTitle, MemberAvatar, tintOf } from "@/components/FamilyParts";
import { t } from "@/lib/i18n";
import { loadCatalogueClient } from "@/lib/products";
import type { CatalogueProduct } from "@/types/catalogue";
import { liveMembers, useFamily } from "@/family/store";
import { weekInsight, type WeekInsight } from "@/family/observations";
import { lastDays, localDay, type LogEntry, type Member } from "@/family/model";
import { dayTotals } from "@/family/totals";
import { amountText, focusOf, totalParts } from "@/family/focus";
import { familyStatus } from "@/nutrition/familyStatus";
import { resolveReference } from "@/nutrition/references";

const s = (k: string) => t(`stitch.familyLens.${k}`);

/** "Sugar awareness · Vegetarian": the member's first focus and diet (or what they avoid). */
function aboutLine(m: Member): string {
  const avoid = m.allergens[0] ? t("fam.avoids", { list: t(`fam.allergen.${m.allergens[0]}`) }) : (m.otherAvoid?.[0] ? t("fam.avoids", { list: m.otherAvoid[0] }) : null);
  return [m.healthNotes[0] ? t(`fam.note.${m.healthNotes[0]}`) : null, m.diet !== "unspecified" ? t(`fam.diet.${m.diet}`) : avoid].filter(Boolean).join(" · ");
}

function MemberCard({ m, entries, day }: { m: Member; entries: LogEntry[]; day: string }) {
  const id = focusOf(m);
  const total = dayTotals(entries, m.id, day)[id];
  const ref = resolveReference(m, id);
  const shown = totalParts(total);
  const status = familyStatus(total, ref).status;
  const value = shown.value === null ? null : shown.partial ? t("fam.atLeast", { amount: amountText(id, shown.value) }) : amountText(id, shown.value);
  const line = total.entries === 0 ? t("p4.noFoodToday") : value === null ? t("fam.status.incomplete", { n: total.missing }) : `${value}${ref ? ` / ${amountText(id, ref.value)}` : ""} · ${t(`nutrient.${id}`)}`;
  return (
    <Link href={`/family/member?id=${encodeURIComponent(m.id)}`} className="member-profile-card w-full text-left bg-surface-container-lowest border border-outline-variant rounded-lg p-gutter-lg hover:border-sage-green active:scale-[0.99] transition-colors duration-state-change flex flex-col gap-gutter-md">
      <div className="flex items-center justify-between gap-gutter-md">
        <div className="flex items-center gap-gutter-md min-w-0">
          <MemberAvatar m={m} size="lg" />
          <div className="min-w-0">
            <div className="flex items-center gap-gutter-sm">
              <h3 className="font-headline text-title-lg text-on-surface break-words">{m.name}</h3>
              {m.age != null && <span className="font-body text-body-sm text-on-surface-variant tabular-nums">{t("p4.years", { n: m.age })}</span>}
            </div>
            <p className="font-body text-body-sm text-on-surface-variant">{aboutLine(m)}</p>
          </div>
        </div>
        <FamilyPill status={total.entries === 0 ? "none_logged" : status} n={total.missing} className="shrink-0" />
      </div>
      <div className={`${tintOf(m)} rounded-md px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm`}>
        <div className="flex flex-col gap-gutter-xs min-w-0">
          <span className="font-body text-body-sm">{s("todayLoggedLabel1")}</span>
          <span className="font-label text-label-lg tabular-nums">{line}</span>
        </div>
        <span className="inline-flex items-center gap-gutter-xs font-label text-label-md shrink-0">
          <span>{s("viewProfile")}</span>
          <Sym name="chevron_right" className="text-[18px]" />
        </span>
      </div>
    </Link>
  );
}

type Catalogue = CatalogueProduct[] | "loading" | "error";

/** F4: one sentence per member, details collapsed (top foods, products to check, one swap). */
function WeekRow({ m, w, catalogue }: { m: Member; w: WeekInsight; catalogue: Catalogue }) {
  const nutrient = t(`nutrient.${w.nutrientId}`);
  const sentence = !w.hasRef ? t("fam.week.noRef", { name: m.name, nutrient }) : w.overDays ? t("fam.week.over", { name: m.name, nutrient, n: w.overDays, total: 7 }) : t("fam.week.noOver", { name: m.name, nutrient });
  const hasDetails = w.contributors.length > 0 || w.checkPacket.length > 0 || w.swap !== null;
  return (
    <li data-week-member={m.id} className="flex flex-col gap-gutter-sm py-gutter-sm border-b border-outline-variant last:border-b-0">
      <div className="flex items-start gap-gutter-sm">
        <MemberAvatar m={m} size="sm" />
        <p className="font-body text-body-sm text-on-surface text-pretty min-w-0">{sentence}</p>
      </div>
      {hasDetails && (
        <Expander label={t("fam.week.details")}>
          <div className="flex flex-col gap-gutter-md pt-gutter-xs">
            {w.contributors.length > 0 && (
              <div className="flex flex-col gap-gutter-xs">
                <h3 className="font-label text-label-md text-on-surface">{t("fam.week.topTitle", { nutrient })}</h3>
                <ol className="flex flex-col gap-gutter-xs">
                  {w.contributors.map((c) => (
                    <li key={c.productRef} className="flex justify-between gap-gutter-sm font-body text-body-sm text-on-surface-variant">
                      <span className="min-w-0 break-words">{c.label}</span>
                      <span className="tabular-nums shrink-0">{t("fam.week.amount", { amount: amountText(w.nutrientId, c.amount), n: c.times })}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {w.checkPacket.length > 0 && (
              <div className="flex flex-col gap-gutter-xs">
                <h3 className="font-label text-label-md text-on-surface">{t("fam.week.checkTitle")}</h3>
                <ul className="font-body text-body-sm text-on-surface-variant list-disc pl-gutter-lg">
                  {w.checkPacket.map((c) => (
                    <li key={c.productRef} className="break-words">{c.label}</li>
                  ))}
                </ul>
                <p className="font-body text-body-sm text-on-surface-variant">{t("fam.week.checkWhy")}</p>
              </div>
            )}
            {w.swap && (
              <div className="flex flex-col gap-gutter-xs" data-swap={w.swap.product.id}>
                <h3 className="font-label text-label-md text-on-surface">{t("fam.week.swapTitle")}</h3>
                <p className="font-body text-body-sm text-on-surface text-pretty">
                  {t("fam.week.swap", { to: `${w.swap.product.brand} ${w.swap.product.name}`, alt: w.swap.alternative, orig: w.swap.original, from: w.swap.from, nutrient, unit: w.swap.basis })}
                </p>
                <p className="font-body text-body-sm text-on-surface-variant">{t("fam.week.swapSource")}</p>
              </div>
            )}
          </div>
        </Expander>
      )}
      {w.overDays > 0 && catalogue === "error" && <p className="font-body text-body-sm text-on-surface-variant">{t("fam.week.loadError")}</p>}
    </li>
  );
}

export function FamilyHub() {
  const fam = useFamily();
  const members = liveMembers(fam);
  const day = fam.ready ? localDay() : "";
  const logged = members.filter((m) => fam.entries.some((e) => !e.deletedAt && e.memberId === m.id && e.day === day)).length;
  const [catalogue, setCatalogue] = useState<Catalogue>("loading");
  const week = day ? lastDays(7, new Date(`${day}T12:00:00`)) : [];
  const insights = members.flatMap((m) => {
    const w = weekInsight(m, fam.entries, week, Array.isArray(catalogue) ? catalogue : []);
    return w ? [{ m, w }] : [];
  });
  const needCatalogue = insights.some((x) => x.w.overDays > 0);
  useEffect(() => {
    window.scrollTo(0, 0); // braces: newer Chromium returns a Promise, which must not become the cleanup
    // Swaps: the public catalogue, asked on every visit whatever the family holds, so the request reveals nothing.
    const ctrl = new AbortController();
    loadCatalogueClient(ctrl.signal).then(
      (r) => setCatalogue(r.k === "ok" ? r.products : r.reason === "signed_out" ? [] : "error"),
      () => undefined, // aborted on leaving the page
    );
    return () => ctrl.abort();
  }, []);

  return (
    <>
      <HouseholdHeader as="p" title={fam.ready ? householdTitle(members) : t("app.name")} />
      <Page>
        <section aria-labelledby="page-heading" className="flex flex-col gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex items-center gap-gutter-sm">
              <h1 id="page-heading" className="font-display text-display-lg-mobile text-on-surface">{s("pageTitle")}</h1>
              {members.length > 0 && <span className="font-label text-label-sm bg-primary-container text-on-primary-container px-gutter-sm py-gutter-xs rounded-full tabular-nums">{t(members.length === 1 ? "p4.profileOne" : "p4.profiles", { n: members.length })}</span>}
            </div>
            <p className="font-body text-body-md text-on-surface-variant">{s("pageSubtitle")}</p>
          </div>
          <Link href="/family/add" className={SK.primary}>
            <Sym name="add" className="text-[20px]" />
            <span>{s("addMemberBtn")}</span>
          </Link>
        </section>

        {!fam.ready ? (
          <div className="flex flex-col gap-gutter-md" aria-busy="true">
            {[0, 1].map((i) => (
              <span key={i} className="skeleton block h-32 rounded-lg" />
            ))}
          </div>
        ) : members.length === 0 ? (
          <section className={`${SK.card} flex flex-col items-center text-center gap-gutter-sm`}>
            <div className="w-12 h-12 rounded-full bg-surface-container-low flex items-center justify-center text-on-surface-variant">
              <Sym name="group" className="text-[24px]" />
            </div>
            <h2 className="font-headline text-title-md text-on-surface">{t("fam.emptyTitle")}</h2>
            <p className="font-body text-body-sm text-on-surface-variant max-w-xs">{t("fam.emptyBody")}</p>
          </section>
        ) : (
          <>
            <section aria-labelledby="family-overview-heading">
              <article className={`${SK.card} flex flex-col gap-gutter-md`}>
                <header className="flex items-center justify-between gap-gutter-sm">
                  <h2 id="family-overview-heading" className="font-headline text-title-lg text-on-surface">{s("overviewHeading")}</h2>
                  <span className="font-label text-label-sm text-on-surface-variant bg-surface-container-low px-gutter-sm py-gutter-xs rounded-full">{s("overviewBadge")}</span>
                </header>
                <div className="grid grid-cols-3 gap-gutter-sm">
                  {(
                    [
                      [members.length, "statTotal"],
                      [logged, "statLoggedToday"],
                      [members.filter((m) => m.references.length > 0).length, "statGoals"],
                    ] as const
                  ).map(([n, k]) => (
                    <div key={k} className="bg-surface-container-low rounded-md p-gutter-md flex flex-col gap-gutter-xs">
                      <span className="font-display text-headline-md text-on-surface tabular-nums">{n}</span>
                      <span className="font-body text-body-sm text-on-surface-variant">{s(k)}</span>
                    </div>
                  ))}
                </div>
                <p className="font-body text-body-sm text-on-surface-variant flex items-start gap-gutter-xs">
                  <Sym name="info" className="text-[16px] text-primary shrink-0 mt-0.5" />
                  <span>{s("overviewNote")}</span>
                </p>
              </article>
            </section>

            <section aria-labelledby="members-heading" className="flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between gap-gutter-sm">
                <h2 id="members-heading" className="font-headline text-headline-md text-on-surface">{s("membersHeading")}</h2>
                <span className="font-body text-body-sm text-on-surface-variant">{s("membersHint")}</span>
              </div>
              <div className="flex flex-col gap-gutter-md">
                {members.map((m) => (
                  <MemberCard key={m.id} m={m} entries={fam.entries} day={day} />
                ))}
              </div>
            </section>

            {insights.length > 0 && (
              <section aria-labelledby="week-heading" className="flex flex-col gap-gutter-md">
                <div className="flex flex-col gap-gutter-xs">
                  <h2 id="week-heading" className="font-headline text-headline-md text-on-surface">{t("fam.week.title")}</h2>
                  <p className="font-body text-body-sm text-on-surface-variant">{t("fam.week.sub")}</p>
                </div>
                <article className={SK.card} aria-busy={needCatalogue && catalogue === "loading"}>
                  <ul className="flex flex-col">
                    {insights.map(({ m, w }) => (
                      <WeekRow key={m.id} m={m} w={w} catalogue={catalogue} />
                    ))}
                  </ul>
                  <p className="font-body text-body-sm text-on-surface-variant pt-gutter-sm">{t("fam.notMedical")}</p>
                </article>
              </section>
            )}
          </>
        )}
        {fam.ready && !fam.persistent && <p role="note" className="font-body text-body-sm text-on-surface-variant">{t("fam.memoryOnly")}</p>}
      </Page>
    </>
  );
}
