"use client";
// "Is this your product?" — the candidate-confirmation step. It shows WHO each record says the product is (image, name,
// brand, variant, pack, barcode, market, source), whether nutrition travelled with it, and asks the user to confirm.
// No green "verified" badge and no confidence percentage: a database record is a candidate, never an approval.
import type { ReactNode } from "react";
import type { NutritionStatus, ProductCandidate } from "@/contracts/candidate";
import { Button, StatusPill } from "@/components/ui";
import { t } from "@/lib/i18n";
import type { EntryView, IdentityBlock } from "@/products/response";

const CONFLICT_REASONS = new Set(["sources_disagree_brand", "sources_disagree_name", "sources_disagree_variant", "sources_disagree_pack", "market_differs", "variant_differs", "pack_differs", "brand_differs", "name_differs", "barcode_only_record", "brand_missing", "name_missing"]);

/** Pack as the user would read it: the structured size when known, else the source's own text. Never invented. */
export function packLabel(c: ProductCandidate): string | null {
  if (c.packQty && c.packUnit) return `${c.packCount ? `${c.packCount} × ` : ""}${c.packQty} ${c.packUnit}`;
  return c.packText;
}

export function CandidateCard({ entry, also, onConfirm, confirmLabel, children }: { entry: { candidate: ProductCandidate; nutrition?: NutritionStatus }; also?: EntryView[]; onConfirm?: () => void; confirmLabel?: string; children?: ReactNode }) {
  const c = entry.candidate;
  const pack = packLabel(c);
  const title = [c.brand, c.name].filter(Boolean).join(" ") || t("identity.noName");
  return (
    <li className="rounded-2xl border border-line bg-surface p-3">
      <div className="flex gap-3">
        {c.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- Open Food Facts image host only (validated by the candidate schema)
          <img src={c.imageUrl} alt={title} width={72} height={72} loading="lazy" referrerPolicy="no-referrer" className="size-[72px] shrink-0 rounded-xl border border-line bg-muted object-contain" />
        ) : (
          <span aria-hidden="true" className="grid size-[72px] shrink-0 place-items-center rounded-xl bg-muted text-center text-[11px] leading-tight text-ink-3">
            {t("identity.noImage")}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="break-words text-[17px] font-extrabold leading-snug">{title}</p>
          <p className="mt-0.5 break-words text-[14px] text-ink-2">
            {[c.variant, pack ? t("identity.pack", { pack }) : null].filter(Boolean).join(" · ") || t("identity.noVariant")}
          </p>
          <p className="mt-0.5 break-words text-[13px] text-ink-3">
            {[c.barcode ? t("identity.barcode", { code: c.barcode }) : null, t(`identity.market.${c.market}`)].filter(Boolean).join(" · ")}
          </p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <StatusPill tone="info" wrap>
          {t(`identity.source.${c.source}`)}
        </StatusPill>
        {entry.nutrition && (
          <StatusPill tone="neutral" wrap>
            {t(`identity.nutrition.${entry.nutrition}`)}
          </StatusPill>
        )}
      </div>
      <p className="mt-2 text-[13px] text-ink-3">{t(c.evidence === "curated" ? "identity.curatedNote" : "identity.communityNote")}</p>
      {also && also.length > 0 && <p className="mt-1 text-[13px] text-ink-3">{t("identity.alsoIn", { sources: also.map((e) => t(`identity.source.${e.candidate.source}`)).join(", ") })}</p>}
      {c.imageUrl && <p className="mt-1 text-[12px] text-ink-3">{t("identity.imageCredit")}</p>}
      {onConfirm && (
        <Button className="mt-3 w-full" onClick={onConfirm}>
          {confirmLabel ?? t("identity.confirm")}
        </Button>
      )}
      {children}
    </li>
  );
}

export function IdentityCandidates({ identity, entries, onConfirm, onReject }: { identity: IdentityBlock; entries: EntryView[]; onConfirm: (e: EntryView) => void; onReject: () => void }) {
  const v = identity.verdict;
  const why = identity.reasons.filter((r) => CONFLICT_REASONS.has(r));
  const canConfirm = v !== "insufficient";
  return (
    <section aria-labelledby="idc-h" className="rise rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-soft)]">
      <h2 id="idc-h" className="text-lg font-semibold leading-snug">
        {t(`identity.title.${v}`)}
      </h2>
      <p className="mt-1 text-[15px] text-ink-2">{t(`identity.body.${v}`)}</p>
      {why.length > 0 && (
        <ul className="mt-2 list-disc space-y-0.5 pl-5 text-[14px] text-ink-2">
          {why.map((r) => (
            <li key={r}>{t(`identity.why.${r}`)}</li>
          ))}
        </ul>
      )}
      {identity.incomplete.length > 0 && <p className="mt-2 text-[14px] font-bold text-ink-2">{t("identity.incomplete")}</p>}
      <ul className="mt-3 space-y-3">
        {identity.groups.map((g) => (
          <CandidateCard key={g.lead} entry={entries[g.lead]} also={g.members.filter((m) => m !== g.lead).map((m) => entries[m])} onConfirm={canConfirm ? () => onConfirm(entries[g.lead]) : undefined} />
        ))}
      </ul>
      <Button variant="secondary" className="mt-3 w-full" onClick={onReject}>
        {t("identity.notMine")}
      </Button>
    </section>
  );
}
