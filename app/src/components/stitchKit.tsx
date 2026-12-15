"use client";
// Shared pieces of the approved Stitch screens (Scan Food, Review Nutrition Label / Details, Calculate Portion).
// Classes are copied from the export; only data binding is ours.
import type { ReactNode } from "react";
import { Sym } from "./ui";
import { MemberAvatar } from "./FamilyParts";
import type { Member } from "@/family/model";
import type { NutrientId } from "@/types/nutrition";
import { t } from "@/lib/i18n";

/** Nutrient names as the Stitch tables write them (two differ from the app-wide short names). */
export const nutrientName = (id: NutrientId) => t(id === "carbohydrate" ? "stitchx.totalCarbohydrate" : id === "fibre" ? "stitchx.dietaryFibre" : `nutrient.${id}`);

export const SK = {
  primary:
    "w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-xl py-gutter-md rounded-full bg-primary text-on-primary font-label text-label-lg shadow-sm hover:opacity-90 active:scale-[0.97] transition-all duration-150 ease-out disabled:opacity-60 disabled:cursor-not-allowed",
  secondary:
    "w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-xl py-gutter-md rounded-full bg-white border border-black/[0.08] text-on-surface font-label text-label-lg hover:bg-surface-container-low active:scale-[0.97] transition-all duration-150 ease-out disabled:opacity-60 disabled:cursor-not-allowed",
  textLink: "w-full inline-flex items-center justify-center py-gutter-sm font-label text-label-md text-primary hover:underline",
  pillPrimary: "inline-flex items-center justify-center min-h-11 px-gutter-md py-gutter-xs rounded-full bg-primary text-on-primary font-label text-label-sm active:scale-[0.97] transition-all duration-150 ease-out disabled:opacity-60",
  pillOutline: "inline-flex items-center justify-center min-h-11 px-gutter-md py-gutter-xs rounded-full bg-white border border-black/[0.08] text-on-surface font-label text-label-sm active:scale-[0.97] transition-all duration-150 ease-out",
  card: "bg-white border border-black/[0.06] rounded-2xl p-gutter-lg shadow-[0_2px_8px_rgba(0,0,0,0.04)]",
  h2: "font-headline text-headline-md tracking-[-0.02em] text-on-surface",
  section: "flex flex-col gap-gutter-sm",
  head: "flex items-center justify-between gap-gutter-sm",
  actions: "pt-gutter-sm pb-gutter-xl mb-gutter-lg flex flex-col gap-gutter-sm scroll-mb-48",
  input:
    "w-full min-h-12 rounded-2xl border border-black/[0.08] bg-white px-gutter-md py-gutter-sm font-body text-body-md text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 focus-visible:ring-2 focus-visible:ring-primary/20",
} as const;

/** The grey "info" note every Stitch screen ends with. */
export function InfoNote({ label, icon = "info", children }: { label: string; icon?: string; children: ReactNode }) {
  return (
    <section aria-label={label}>
      <div className="bg-surface-container-low border border-outline-variant rounded-xl p-gutter-lg flex items-start gap-gutter-sm">
        <Sym name={icon} className="text-primary text-[20px] shrink-0 mt-0.5" />
        <div className="font-body text-body-sm text-on-surface-variant text-pretty">{children}</div>
      </div>
    </section>
  );
}

const BADGE = {
  success: "bg-success-container text-on-success-container",
  warning: "bg-warning-container text-on-warning-container",
  error: "bg-error-container text-on-error-container",
  neutral: "bg-surface-container-low text-on-surface-variant",
  primary: "bg-primary-container text-on-primary-container",
} as const;
export function Badge({ tone, icon, children }: { tone: keyof typeof BADGE; icon?: string; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full ${BADGE[tone]} font-label text-label-sm`}>
      {icon && <Sym name={icon} className="text-[13px]" />}
      <span>{children}</span>
    </span>
  );
}

/** A coloured status banner (success / warning / error) with a title, body and optional actions. */
export function Banner({ tone, icon, title, children, actions }: { tone: "success" | "warning" | "error" | "primary"; icon: string; title: string; children?: ReactNode; actions?: ReactNode }) {
  const c =
    tone === "success"
      ? "bg-success-container border-sage-green text-on-success-container"
      : tone === "warning"
        ? "bg-warning-container border-outline-variant text-on-warning-container"
        : tone === "error"
          ? "bg-error-container border-outline-variant text-on-error-container"
          : "bg-primary-container border-sage-green text-on-primary-container";
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`rounded-xl border ${c} p-gutter-lg flex flex-col gap-gutter-sm`}>
      <div className="flex items-start gap-gutter-sm">
        <Sym name={icon} className="text-[22px] shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0 flex flex-col gap-gutter-xs">
          <p className="font-headline text-title-md">{title}</p>
          {children && <div className="font-body text-body-sm text-pretty">{children}</div>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-gutter-sm pt-gutter-xs">{actions}</div>}
    </div>
  );
}

/** Stitch 4-across member picker ("Checking for" / "Who will consume this?"). Tapping the chosen member clears it. */
export function MemberPicker({ members, value, onChange, label }: { members: Member[]; value: string | null; onChange: (id: string | null) => void; label: string }) {
  return (
    <div className="grid grid-cols-4 gap-gutter-sm" role="group" aria-label={label}>
      {members.map((m) => {
        const on = m.id === value;
        return (
          <button
            key={m.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? null : m.id)}
            className={`relative flex flex-col items-center gap-gutter-xs p-gutter-sm rounded-lg border transition-colors duration-state-change ${on ? "border-primary bg-primary-container ring-2 ring-primary" : "bg-surface-container-lowest border-outline-variant hover:border-sage-green"}`}
          >
            <span className="relative">
              <MemberAvatar m={m} size="pill" />
              {on && (
                <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-primary text-on-primary flex items-center justify-center">
                  <Sym name="check" className="text-[12px]" />
                </span>
              )}
            </span>
            <span className="font-label text-label-sm text-on-surface max-w-full truncate">{m.name}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Product tile + brand + name, as on Review Nutrition Details and Calculate Portion (no product photo is stored). */
export function ProductTile() {
  return (
    <div className="w-16 h-16 rounded-lg bg-surface-container-low border border-outline-variant overflow-hidden shrink-0 flex items-center justify-center">
      <Sym name="inventory_2" className="text-on-surface-variant text-[28px]" />
    </div>
  );
}
