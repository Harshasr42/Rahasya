"use client";
// One family member: today's bars (icon + words + %), a 7-day strip, plain observations, today's entries (change the
// portion or delete with undo), edit and delete the member. Only "Add to today" ever logs anything.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Button, ConfirmDialog, EmptyState, Header, Page, Toast } from "@/components/ui";
import { MemberAvatar, MemberSheet, StatusBar, showAmount } from "@/components/FamilyParts";
import { IconBarcode, IconClose, IconMinus, IconPencil, IconPlus } from "@/components/icons";
import { t } from "@/lib/i18n";
import { portionLabel } from "@/lib/labels";
import { deleteEntry, deleteMember, liveMembers, undoDeleteEntry, updateEntryPortion, updateMember, useFamily } from "@/family/store";
import { lastDays, localDay, TRACKED, type LogEntry, type TrackedNutrient } from "@/family/model";
import { dayTotals } from "@/family/totals";
import { observations, weekStrip } from "@/family/observations";
import { familyStatus, type FamilyStatus } from "@/nutrition/familyStatus";
import { resolveReference } from "@/nutrition/references";
import { stepPortion } from "@/nutrition/portion";
import type { Portion } from "@/types/nutrition";

const CELL: Record<FamilyStatus, string> = {
  ok: "bg-ok",
  caution: "bg-caution",
  over: "bg-over",
  progress: "bg-info",
  reached: "bg-info",
  neutral: "bg-ink-3",
  incomplete: "bg-line-strong [background-image:repeating-linear-gradient(45deg,transparent_0_3px,rgb(255_255_255/0.7)_3px_5px)]",
  no_reference: "bg-muted",
  none_logged: "bg-muted",
};
const CELL_MARK: Partial<Record<FamilyStatus, string>> = { over: "!", caution: "~", incomplete: "?" };

function stepEntry(p: Portion, dir: 1 | -1): Portion {
  if (p.kind === "servings" || p.kind === "pieces") {
    const n = Math.max(0.5, Number(p.count) + dir * 0.5);
    return { ...p, count: String(n) };
  }
  if (p.kind === "quantity") return stepPortion(p, dir);
  return p;
}

export function MemberScreen() {
  const id = useSearchParams().get("id") ?? "";
  const router = useRouter();
  const fam = useFamily();
  const m = liveMembers(fam).find((x) => x.id === id) ?? null;
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [undo, setUndo] = useState<LogEntry | null>(null);
  const today = localDay();
  const days = useMemo(() => lastDays(7), []);

  if (!fam.ready) return null;
  if (!m)
    return (
      <>
        <Header sample={false} back={{ href: "/family", label: t("tabs.family") }} />
        <Page>
          <EmptyState title={t("fam.memberGone")} action={<Link href="/family" className="font-bold text-primary">{t("fam.backToFamily")}</Link>} />
        </Page>
      </>
    );

  const totals = dayTotals(fam.entries, m.id, today);
  const withRef = TRACKED.filter((nid) => resolveReference(m, nid));
  const withoutRef = TRACKED.filter((nid) => !resolveReference(m, nid));
  const todays = fam.entries.filter((e) => !e.deletedAt && e.memberId === m.id && e.day === today);
  const strip = weekStrip(m, fam.entries, days);
  const obs = observations(m, fam.entries, days);

  return (
    <>
      <Header sample={false} back={{ href: "/family", label: t("tabs.family") }} />
      <Page>
        <div className="flex items-center gap-3">
          <MemberAvatar m={m} size="lg" />
          <div className="min-w-0 flex-1">
            <h1 className="break-words text-[1.75rem] font-extrabold leading-tight">{m.name}</h1>
            <p className="text-[15px] text-ink-3">
              {t(`fam.age.${m.ageBand}`)}
              {m.diet !== "unspecified" && ` · ${t(`fam.diet.${m.diet}`)}`}
              {m.allergens.length > 0 && ` · ${t("fam.avoids", { list: m.allergens.map((a) => t(`fam.allergen.${a}`)).join(", ") })}`}
            </p>
          </div>
          <Button variant="secondary" onClick={() => setEditing(true)} aria-label={t("fam.form.editTitle")}>
            <IconPencil size={18} />
          </Button>
        </div>

        {/* Today: one result per nutrient */}
        <section aria-labelledby="today-h" className="mt-5 rounded-2xl border border-line bg-surface px-4 py-2 shadow-[var(--shadow-soft)]">
          <h2 id="today-h" className="pt-2 text-lg font-extrabold">
            {t("fam.today")}
          </h2>
          <p className="text-[14px] text-ink-3">{t("fam.colourNote")}</p>
          {withRef.length > 0 ? (
            <ul className="divide-y divide-line">
              {withRef.map((nid) => {
                const ref = resolveReference(m, nid);
                return <StatusBar key={nid} id={nid} status={familyStatus(totals[nid], ref)} total={totals[nid]} reference={ref} />;
              })}
            </ul>
          ) : (
            <p className="py-3 text-[15px] text-ink-2">{t("fam.noRefsYet")}</p>
          )}
          {withoutRef.length > 0 && (
            <div className="border-t border-line py-3">
              <p className="text-[14px] font-bold text-ink-2">{t("fam.otherAmounts")}</p>
              <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-[15px]">
                {withoutRef.map((nid) => (
                  <div key={nid} className="contents">
                    <dt>{t(`nutrient.${nid}`)}</dt>
                    <dd className="num text-right font-bold">
                      {totals[nid].entries === 0 ? "—" : totals[nid].value !== null ? showAmount(nid, totals[nid].value) : t("fam.atLeast", { amount: showAmount(nid, totals[nid].knownPart) })}
                    </dd>
                  </div>
                ))}
              </dl>
              <Button variant="ghost" className="-ml-2 mt-1" onClick={() => setEditing(true)}>
                {t("fam.setLimit")}
              </Button>
            </div>
          )}
        </section>

        {/* Today's entries */}
        <section aria-labelledby="entries-h" className="mt-5">
          <div className="flex items-end justify-between gap-3">
            <h2 id="entries-h" className="text-lg font-extrabold">
              {t("fam.entriesTitle")}
            </h2>
            <Link href="/barcode" className="pressable inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 font-bold text-primary hover:bg-primary-wash">
              <IconBarcode size={18} /> {t("fam.addFood")}
            </Link>
          </div>
          {todays.length === 0 ? (
            <p className="mt-2 rounded-2xl border border-dashed border-line-strong px-4 py-4 text-ink-2">{t("fam.noEntries")}</p>
          ) : (
            <ul className="mt-2 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
              {todays.map((e) => (
                <li key={e.id} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words font-bold">{e.productLabel}</p>
                      <p className="text-[13px] text-ink-3">
                        {e.sourceLabel}
                        {e.sample && e.sourceLabel !== t("app.sampleBadge") && ` · ${t("app.sampleBadge")}`}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={t("fam.removeEntry", { name: e.productLabel })}
                      className="pressable grid size-11 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-muted hover:text-ink"
                      onClick={async () => {
                        await deleteEntry(e.id);
                        setUndo(e);
                        setToast(t("fam.entryRemoved"));
                      }}
                    >
                      <IconClose size={16} />
                    </button>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <Button variant="secondary" className="min-h-11 px-3" aria-label={t("product.less")} onClick={() => updateEntryPortion(e.id, stepEntry(e.portion, -1))}>
                      <IconMinus size={16} />
                    </Button>
                    <span className="min-w-0 flex-1 text-center font-bold">{portionLabel(e.portion)}</span>
                    <Button variant="secondary" className="min-h-11 px-3" aria-label={t("product.more")} onClick={() => updateEntryPortion(e.id, stepEntry(e.portion, 1))}>
                      <IconPlus size={16} />
                    </Button>
                  </div>
                  <p className="mt-1 text-[14px] text-ink-2">
                    {(["sodium", "total_sugars", "energy"] as TrackedNutrient[]).map((nid) => `${t(`nutrient.${nid}`)} ${showAmount(nid, e.amounts[nid].value)}`).join(" · ")}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {undo && (
            <Button
              variant="ghost"
              className="mt-2"
              onClick={async () => {
                await undoDeleteEntry(undo.id);
                setUndo(null);
              }}
            >
              {t("fam.undo")}
            </Button>
          )}
        </section>

        {/* 7 days */}
        <section aria-labelledby="week-h" className="mt-6 rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-soft)]">
          <h2 id="week-h" className="text-lg font-extrabold">
            {t("fam.weekTitle")}
          </h2>
          {strip.length === 0 ? (
            <p className="mt-1 text-[15px] text-ink-2">{t("fam.weekNoRefs")}</p>
          ) : (
            <table className="mt-2 w-full border-separate border-spacing-y-1 text-[14px]">
              <caption className="sr-only">{t("fam.weekTitle")}</caption>
              <thead>
                <tr>
                  <th scope="col" className="text-left font-bold text-ink-3">
                    <span className="sr-only">{t("fam.nutrient")}</span>
                  </th>
                  {days.map((d) => (
                    <th key={d} scope="col" className="w-8 text-center font-bold text-ink-3">
                      {new Date(`${d}T12:00:00`).toLocaleDateString("en-IN", { weekday: "narrow" })}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {strip.map((row) => (
                  <tr key={row.nutrientId}>
                    <th scope="row" className="pr-2 text-left font-bold">
                      {t(`nutrient.${row.nutrientId}`)}
                    </th>
                    {row.cells.map((c) => (
                      <td key={c.day} className="text-center">
                        <span
                          title={`${c.day}: ${t(`fam.status.${c.status}`, { pct: "", n: "" })}`}
                          className={`mx-auto grid size-7 place-items-center rounded-md text-[13px] font-extrabold text-white ${CELL[c.status]}`}
                        >
                          {CELL_MARK[c.status] ?? ""}
                          <span className="sr-only">{`${c.day}: ${t(`fam.status.${c.status}`, { pct: "", n: "" })}`}</span>
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="mt-2 text-[13px] text-ink-3">{t("fam.weekKey")}</p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-[15px] text-ink-2">
            {obs.map((o, i) => (
              <li key={i}>
                {t(o.key, {
                  ...o.vars,
                  nutrient: typeof o.vars.nutrient === "string" ? t(`nutrient.${o.vars.nutrient}`) : "",
                  list: typeof o.vars.list === "string" ? o.vars.list.split(",").map((x) => t(`nutrient.${x}`)).join(", ") : "",
                })}
              </li>
            ))}
          </ul>
        </section>

        <p className="mt-6 text-[14px] text-ink-3">{t("fam.notMedical")}</p>
      </Page>

      {editing && (
        <MemberSheet
          initial={m}
          onClose={() => setEditing(false)}
          onSave={async (d) => updateMember(m.id, d)}
          onDelete={() => {
            setEditing(false);
            setConfirmDelete(true);
          }}
        />
      )}
      {confirmDelete && (
        <ConfirmDialog
          destructive
          title={t("fam.deleteTitle", { name: m.name })}
          body={t("fam.deleteBody")}
          confirmLabel={t("fam.deleteConfirm")}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={async () => {
            await deleteMember(m.id);
            router.push("/family");
          }}
        />
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}
