"use client";
// Family Lens building blocks shared by Home, Family Lens, the member profile and Tracking.
// Colours mean progress against the member's OWN reference — never food quality.
import Link from "next/link";
import Decimal from "decimal.js";
import { t } from "@/lib/i18n";
import { LangChip, Sym } from "./ui";
import { liveMembers, useFamily } from "@/family/store";
import { useReminders } from "@/lib/reminders";
import { type Member, type TrackedNutrient } from "@/family/model";
import type { FamilyStatus } from "@/nutrition/familyStatus";
import { formatNutrient } from "@/nutrition/format";

// Stitch avatar discs (Home / Family Lens): soft-mint, butter-yellow, soft-peach, lavender, with two-letter initials.
export const MEMBER_TINTS = ["bg-soft-mint text-on-soft-mint", "bg-butter-yellow text-on-butter-yellow", "bg-soft-peach text-on-soft-peach", "bg-lavender text-on-lavender"];
export const tintOf = (m: Pick<Member, "colour">) => MEMBER_TINTS[m.colour % MEMBER_TINTS.length];

/** Stitch initials: the first two letters of the name, upper-case ("Ananya" → "AN"). */
export const initials = (name: string) => (name.trim().slice(0, 2) || "?").toUpperCase();

export function MemberAvatar({ m, size = "md" }: { m: Pick<Member, "name" | "colour" | "photo">; size?: "sm" | "md" | "lg" | "xl" | "pill" }) {
  // "pill": the 40 px disc of the Stitch member pickers; "lg": Family Lens cards; "xl": the member profile.
  const s = size === "xl" ? "w-16 h-16" : size === "lg" ? "w-12 h-12" : size === "sm" ? "w-8 h-8" : size === "pill" ? "w-10 h-10" : "w-11 h-11";
  return (
    <div aria-hidden="true" className={`${s} rounded-full ${tintOf(m)} flex items-center justify-center shrink-0 overflow-hidden`}>
      {m.photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- small on-device data URL
        <img src={m.photo} alt="" className="w-full h-full object-cover" />
      ) : (
        <span className={`${size === "pill" ? "font-label text-label-md" : "font-headline text-label-lg"}`}>{initials(m.name)}</span>
      )}
    </div>
  );
}

/** Display a canonical amount (kcal for energy, g otherwise) with the project's formatter. */
export function showAmount(id: TrackedNutrient, value: string | null): string {
  if (value === null) return t("fam.notDeclared");
  const v = new Decimal(value);
  if (id === "energy") return formatNutrient(v, "kcal");
  if (id === "sodium" && v.lt(1)) return formatNutrient(v.mul(1000), "mg");
  return formatNutrient(v, "g");
}

const PILL: Partial<Record<FamilyStatus, [string, string]>> = {
  ok: ["bg-success-container text-on-success-container", "statusOnTrack"],
  progress: ["bg-success-container text-on-success-container", "statusOnTrack"],
  caution: ["bg-warning-container text-on-warning-container", "statusApproaching"],
};
/** The Stitch status pill. States Stitch does not draw use the app's own words. */
export function FamilyPill({ status, n, className = "" }: { status: FamilyStatus; n: number; className?: string }) {
  const p = PILL[status];
  const cls = p?.[0] ?? (status === "over" ? "bg-error-container text-on-error-container" : status === "reached" ? "bg-success-container text-on-success-container" : "bg-surface-container-low text-on-surface-variant");
  const text = status === "none_logged" ? t("stitch.homeDashboard.statusNoLogs") : p ? t(`stitch.homeDashboard.${p[1]}`) : t(`fam.status.${status}`, { n });
  return <span className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full ${cls} font-label text-label-sm ${className}`}>{text}</span>;
}

/** No household name is stored: the self profile's name, else a plain fallback. */
export const householdTitle = (members: Member[]) => {
  const self = members.find((m) => m.isSelf);
  return self ? t("stitchx.household", { name: self.name }) : t("stitchx.householdNone");
};

/** Home and Family Lens header: bell → reminders, profile → your own profile (or making it), menu → More. */
export function HouseholdHeader({ title, as: Title = "h1" }: { title: string; as?: "h1" | "p" }) {
  const fam = useFamily();
  const self = liveMembers(fam).find((m) => m.isSelf);
  const { list } = useReminders();
  const btn = "relative inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low transition-colors duration-state-change";
  return (
    <header className="sticky top-inset z-30 bg-surface border-b border-outline-variant px-page-margin py-gutter-md flex items-center justify-between gap-gutter-sm">
      <div className="flex items-center gap-gutter-md min-w-0">
        <div className="hidden min-[400px]:flex w-10 h-10 rounded-full bg-primary items-center justify-center shrink-0">
          <Sym name="eco" className="text-on-primary text-[20px]" />
        </div>
        <div className="min-w-0">
          <p className="font-body text-body-sm text-on-surface-variant">{t("stitch.homeDashboard.greeting")}</p>
          <Title className="font-headline text-title-lg text-on-surface truncate">{title}</Title>
        </div>
      </div>
      <div className="flex items-center gap-gutter-xs shrink-0">
        <LangChip />
        <Link href="/notifications" aria-label={list.length ? t("p5.bellCount", { n: list.length }) : t("p5.bell")} className={btn}>
          <Sym name="notifications" className="text-[20px]" />
          {list.length > 0 && <span aria-hidden="true" className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-error ring-2 ring-surface" />}
        </Link>
        <Link href={self ? `/family/member?id=${encodeURIComponent(self.id)}` : "/family/add?self=1"} aria-label={t("p5.profile")} className={btn}>
          {self ? <MemberAvatar m={self} size="pill" /> : <Sym name="person" className="text-[20px]" />}
        </Link>
        <Link href="/more" aria-label={t("p5.more")} className={btn}>
          <Sym name="menu" className="text-[20px]" />
        </Link>
      </div>
    </header>
  );
}
