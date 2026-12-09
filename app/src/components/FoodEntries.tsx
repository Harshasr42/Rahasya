"use client";
// Logged food, as on the member profile and Daily Tracking: change the portion (recomputed by the engine from the
// stored records), delete, and undo the last delete.
import { useState } from "react";
import Link from "next/link";
import { IconButton, Sym } from "./ui";
import { keyOf, useRecents } from "@/lib/recents";
import { SK } from "./stitchKit";
import { t } from "@/lib/i18n";
import { portionLabel } from "@/lib/labels";
import { stepPortion } from "@/nutrition/portion";
import { deleteEntry, undoDeleteEntry, updateEntryPortion } from "@/family/store";
import type { LogEntry, TrackedNutrient } from "@/family/model";
import { amountText } from "@/family/focus";
import type { Portion } from "@/types/nutrition";

function step(p: Portion, dir: 1 | -1): Portion {
  const next = stepPortion(p, dir);
  const n = Number(next.kind === "quantity" ? next.value : next.kind === "pack" ? next.fraction : next.count);
  return n > 0 ? next : p; // a logged portion is never zero: delete it instead
}

export const timeOf = (e: LogEntry) => new Date(e.eatenAt ?? e.updatedAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

const SHOWN: TrackedNutrient[] = ["energy", "total_sugars", "added_sugars", "protein", "sodium"];

export function FoodEntries({ entries, memberName }: { entries: LogEntry[]; memberName?: (id: string) => string | undefined }) {
  const recents = useRecents();
  const [editing, setEditing] = useState<string | null>(null);
  const [removed, setRemoved] = useState<LogEntry | null>(null);
  const [failed, setFailed] = useState(false);
  const run = (p: Promise<unknown>) => p.then(() => setFailed(false), () => setFailed(true));

  return (
    <div className="flex flex-col gap-gutter-sm">
      {entries.map((e) => (
        <article key={e.id} data-entry className="bg-surface-container-lowest border border-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-sm">
          <div className="flex items-start justify-between gap-gutter-sm">
            <div className="min-w-0">
              {(() => {
                // Open the product this food came from, when this phone still has it (homemade food has none).
                const r = recents.find((x) => e.productRef.endsWith(x.ref));
                return r ? (
                  <Link href={`/product?open=${encodeURIComponent(keyOf(r))}`} className="inline-flex items-center gap-gutter-xs font-headline text-title-md text-on-surface break-words hover:text-primary">
                    <span>{e.productLabel}</span>
                    <Sym name="chevron_right" className="text-[18px] text-on-surface-variant" />
                  </Link>
                ) : (
                  <h3 className="font-headline text-title-md text-on-surface break-words">{e.productLabel}</h3>
                );
              })()}
              <p className="font-body text-body-sm text-on-surface-variant tabular-nums">
                {[portionLabel(e.portion), timeOf(e), memberName?.(e.memberId)].filter(Boolean).join(" · ")}
              </p>
            </div>
            <div className="flex gap-gutter-xs shrink-0">
              <IconButton icon="edit" label={t("p4.editEntry", { name: e.productLabel })} aria-expanded={editing === e.id} onClick={() => setEditing(editing === e.id ? null : e.id)} />
              <IconButton
                icon="delete"
                label={t("fam.removeEntry", { name: e.productLabel })}
                onClick={() => void run(deleteEntry(e.id).then(() => setRemoved(e)))}
              />
            </div>
          </div>
          <ul className="bg-surface-container-low rounded-md px-gutter-sm py-gutter-xs flex flex-wrap gap-x-gutter-md font-body text-body-sm text-on-surface tabular-nums">
            {SHOWN.map((id) => {
              const v = e.amounts[id]?.value ?? null;
              return (
                <li key={id} className={v === null ? "text-on-surface-variant" : ""}>
                  {t(`nutrient.${id}`)} {v === null ? t("fam.notDeclared") : amountText(id, v)}
                </li>
              );
            })}
          </ul>
          <p className="font-body text-body-sm text-on-surface-variant">{e.sourceLabel}</p>
          {editing === e.id && (
            <div className="flex items-center gap-gutter-sm">
              <IconButton icon="remove" label={t("product.less")} onClick={() => void run(updateEntryPortion(e.id, step(e.portion, -1)))} />
              <span className="flex-1 text-center font-label text-label-lg tabular-nums">{portionLabel(e.portion)}</span>
              <IconButton icon="add" label={t("product.more")} onClick={() => void run(updateEntryPortion(e.id, step(e.portion, 1)))} />
            </div>
          )}
        </article>
      ))}
      {removed && (
        <div role="status" className="flex items-center justify-between gap-gutter-sm">
          <span className="font-body text-body-sm text-on-surface-variant">{t("fam.entryRemoved")}</span>
          <button type="button" className={SK.pillOutline} onClick={() => void run(undoDeleteEntry(removed.id).then(() => setRemoved(null)))}>{t("fam.undo")}</button>
        </div>
      )}
      {failed && <p role="alert" className="font-body text-body-sm text-error">{t("fam.form.saveFailed")}</p>}
    </div>
  );
}
