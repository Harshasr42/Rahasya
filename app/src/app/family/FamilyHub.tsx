"use client";
// Family tab: everyone in the family, today, at a glance. One result per person (their status words), one action
// (open the person), details inside. Colours mean progress against each person's OWN reference — never food quality.
import Link from "next/link";
import { PhotoBanner } from "@/components/PhotoBanner";
import { useMemo, useState } from "react";
import { Button, EmptyState, Header, Page, StatusPill } from "@/components/ui";
import { MemberAvatar, MemberSheet } from "@/components/FamilyParts";
import { IconAlert, IconCheck, IconChevron, IconPlus, IconUsers } from "@/components/icons";
import { t } from "@/lib/i18n";
import { addMember, liveMembers, useFamily } from "@/family/store";
import { localDay, TRACKED, type Member } from "@/family/model";
import { dayTotals } from "@/family/totals";
import { familyStatus } from "@/nutrition/familyStatus";
import { resolveReference } from "@/nutrition/references";

function todaySummary(m: Member, entries: Parameters<typeof dayTotals>[0]) {
  const totals = dayTotals(entries, m.id, localDay());
  const statuses = TRACKED.map((id) => familyStatus(totals[id], resolveReference(m, id)).status);
  return {
    items: totals.sodium.entries,
    over: statuses.filter((s) => s === "over").length,
    caution: statuses.filter((s) => s === "caution").length,
    incomplete: statuses.filter((s) => s === "incomplete").length,
  };
}

export function FamilyHub() {
  const fam = useFamily();
  const members = liveMembers(fam);
  const [adding, setAdding] = useState(false);
  const summaries = useMemo(() => new Map(members.map((m) => [m.id, todaySummary(m, fam.entries)])), [members, fam.entries]);

  return (
    <>
      <Header sample={false} />
      <Page>
        <PhotoBanner src="/photos/family-thali.jpg" />
        <div className="flex items-end justify-between gap-3">
          <h1 className="text-[2rem] font-semibold leading-tight">{t("fam.title")}</h1>
          {members.length > 0 && (
            <Button variant="secondary" onClick={() => setAdding(true)} className="shrink-0">
              <IconPlus size={18} /> {t("fam.add")}
            </Button>
          )}
        </div>
        <p className="mt-1 text-ink-2">{t("fam.lead")}</p>

        {!fam.ready ? (
          <div className="mt-5 space-y-2" aria-busy="true">
            {[0, 1].map((i) => (
              <span key={i} className="skeleton block h-20" />
            ))}
          </div>
        ) : members.length === 0 ? (
          <div className="mt-5">
            <EmptyState
              icon={<IconUsers size={28} />}
              title={t("fam.emptyTitle")}
              body={t("fam.emptyBody")}
              action={
                <Button onClick={() => setAdding(true)}>
                  <IconPlus size={18} /> {t("fam.addFirst")}
                </Button>
              }
            />
          </div>
        ) : (
          <ul className="mt-5 space-y-3">
            {members.map((m) => {
              const s = summaries.get(m.id)!;
              return (
                <li key={m.id}>
                  <Link
                    href={`/family/member?id=${encodeURIComponent(m.id)}`}
                    className="pressable flex min-h-20 items-center gap-3 rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-soft)] hover:bg-muted/50"
                  >
                    <MemberAvatar m={m} />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-lg font-extrabold">{m.name}</span>
                      <span className="block text-[14px] text-ink-3">
                        {t(`fam.age.${m.ageBand}`)} · {s.items ? t("fam.itemsToday", { n: s.items }) : t("fam.nothingToday")}
                      </span>
                      <span className="mt-1 flex flex-wrap gap-1.5">
                        {s.over > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-over-wash px-2 py-0.5 text-[13px] font-bold text-over"><IconAlert size={13} />{t("fam.pill.over", { n: s.over })}</span>}
                        {s.caution > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-caution-wash px-2 py-0.5 text-[13px] font-bold text-caution"><IconAlert size={13} />{t("fam.pill.caution", { n: s.caution })}</span>}
                        {s.incomplete > 0 && <StatusPill>{t("fam.pill.incomplete", { n: s.incomplete })}</StatusPill>}
                        {s.items > 0 && s.over === 0 && s.caution === 0 && s.incomplete === 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-ok-wash px-2 py-0.5 text-[13px] font-bold text-ok"><IconCheck size={13} />{t("fam.pill.ok")}</span>
                        )}
                      </span>
                    </span>
                    <IconChevron size={18} className="shrink-0 text-ink-3" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-6 space-y-1 text-[14px] text-ink-3">
          <p>{t("fam.colourNote")}</p>
          <p>{t("fam.notMedical")}</p>
          <p>{fam.persistent ? t("fam.deviceOnly") : t("fam.memoryOnly")}</p>
          <p>
            <Link href="/more/privacy" className="font-bold text-primary">
              {t("fam.privacyLink")}
            </Link>
          </p>
        </div>
      </Page>
      {adding && (
        <MemberSheet
          onClose={() => setAdding(false)}
          onSave={async (d) => {
            await addMember(d);
          }}
        />
      )}
    </>
  );
}
