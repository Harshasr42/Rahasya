"use client";
// Family Lens building blocks: avatar, status bar (icon + words + % + bar; colour only for limits), member form.
// Colours mean progress against the member's OWN reference — never food quality — and every screen says so.
import { useState, type ReactNode } from "react";
import { t } from "@/lib/i18n";
import { Button, Sheet, TextField } from "./ui";
import { IconAlert, IconCheck, IconMinus, IconQuestion } from "./icons";
import {
  AGE_BANDS,
  ALLERGENS,
  DIETS,
  HEALTH_NOTES,
  SEXES,
  TRACKED,
  canonicalUnit,
  isAdultBand,
  type Member,
  type PersonalReference,
  type TrackedNutrient,
} from "@/family/model";
import type { MemberDraft } from "@/family/store";
import type { FamilyStatus, StatusResult } from "@/nutrition/familyStatus";
import { NOTE_SUGGESTS, type ResolvedReference } from "@/nutrition/references";
import { formatNutrient } from "@/nutrition/format";
import Decimal from "decimal.js";

// Stitch avatar discs (Home / Family Lens): soft-mint, butter-yellow, soft-peach, lavender, with two-letter initials.
const COLOURS = ["bg-soft-mint text-on-soft-mint", "bg-butter-yellow text-on-butter-yellow", "bg-soft-peach text-on-soft-peach", "bg-lavender text-on-lavender"];

/** Stitch initials: the first two letters of the name, upper-case ("Ananya" → "AN"). */
export const initials = (name: string) => (name.trim().slice(0, 2) || "?").toUpperCase();

export function MemberAvatar({ m, size = "md" }: { m: Pick<Member, "name" | "colour">; size?: "sm" | "md" | "lg" | "pill" }) {
  // "pill": the 40 px disc of the Stitch member pickers (Scan Food "Checking for", Calculate Portion "Who will consume this?").
  const s = size === "lg" ? "w-14 h-14" : size === "sm" ? "w-8 h-8" : size === "pill" ? "w-10 h-10" : "w-11 h-11";
  return (
    <div aria-hidden="true" className={`${s} rounded-full ${COLOURS[m.colour % COLOURS.length]} flex items-center justify-center shrink-0 overflow-hidden`}>
      <span className={`${size === "pill" ? "font-label text-label-md" : "font-headline text-label-lg"}`}>{initials(m.name)}</span>
    </div>
  );
}

const STATUS_STYLE: Record<FamilyStatus, { bar: string; text: string; icon: ReactNode }> = {
  ok: { bar: "bg-ok", text: "text-ok", icon: <IconCheck size={15} /> },
  caution: { bar: "bg-caution", text: "text-caution", icon: <IconAlert size={15} /> },
  over: { bar: "bg-over", text: "text-over", icon: <IconAlert size={15} /> },
  progress: { bar: "bg-info", text: "text-info", icon: <IconMinus size={15} /> },
  reached: { bar: "bg-info", text: "text-info", icon: <IconCheck size={15} /> },
  neutral: { bar: "bg-ink-3", text: "text-ink-2", icon: <IconMinus size={15} /> },
  incomplete: { bar: "bg-line-strong", text: "text-ink-2", icon: <IconQuestion size={15} /> },
  no_reference: { bar: "bg-line", text: "text-ink-3", icon: <IconMinus size={15} /> },
  none_logged: { bar: "bg-line", text: "text-ink-3", icon: <IconMinus size={15} /> },
};

/** Display a canonical amount (kcal for energy, g otherwise) with the project's formatter. */
export function showAmount(id: TrackedNutrient, value: string | null): string {
  if (value === null) return t("fam.notDeclared");
  const v = new Decimal(value);
  if (id === "energy") return formatNutrient(v, "kcal");
  if (id === "sodium" && v.lt(1)) return formatNutrient(v.mul(1000), "mg");
  return formatNutrient(v, "g");
}

/** One nutrient for one person today: icon + words + % + bar. The colour is never the only signal. */
export function StatusBar({ id, status, total, reference }: { id: TrackedNutrient; status: StatusResult; total: { value: string | null; knownPart: string | null; missing: number }; reference: ResolvedReference | null }) {
  const st = STATUS_STYLE[status.status];
  const approx = status.status === "neutral" ? "≈ " : "";
  const amount = total.value !== null ? showAmount(id, total.value) : total.knownPart !== null ? t("fam.atLeast", { amount: showAmount(id, total.knownPart) }) : "—";
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="font-bold">{t(`nutrient.${id}`)}</span>
        <span className="num text-[15px] font-bold">
          {amount}
          {reference && <span className="font-normal text-ink-3"> / {approx}{showAmount(id, reference.value)}</span>}
        </span>
      </div>
      <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <span className={`grow-x block h-full rounded-full ${st.bar}`} style={{ width: `${Math.max(status.fill * 100, status.fill > 0 ? 3 : 0)}%` }} />
      </div>
      <p className={`mt-1 flex items-center gap-1 text-[14px] font-bold ${st.text}`}>
        {st.icon}
        {t(`fam.status.${status.status}`, { pct: status.percent ?? "", n: total.missing })}
        {status.percent !== null && status.status !== "incomplete" && status.status !== "none_logged" && <span className="font-normal text-ink-3"> · {approx}{status.percent}%</span>}
      </p>
      {reference && (
        <p className="text-[13px] text-ink-3">
          {t(`fam.refLabel.${reference.label}`)}
          {reference.formula && ` (${reference.formula})`}
        </p>
      )}
    </li>
  );
}

// ---------------------------------------------------------------- member form

function Chips<T extends string>({ label, options, value, onChange, multi = false, keyPrefix }: { label: string; options: readonly T[]; value: T[]; onChange: (v: T[]) => void; multi?: boolean; keyPrefix: string }) {
  return (
    <fieldset className="mt-4">
      <legend className="text-[14px] font-bold text-ink-2">{label}</legend>
      <div className="mt-1 flex flex-wrap gap-2">
        {options.map((o) => {
          const on = value.includes(o);
          return (
            <button
              key={o}
              type="button"
              role={multi ? "checkbox" : "radio"}
              aria-checked={on}
              onClick={() => onChange(multi ? (on ? value.filter((x) => x !== o) : [...value, o]) : [o])}
              className={`pressable min-h-11 rounded-full border px-3.5 text-[15px] font-bold ${on ? "border-primary bg-primary" : "border-line-strong bg-surface text-ink hover:bg-muted"}`}
            >
              {t(`${keyPrefix}.${o}`)}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

const REF_TYPE_FOR: Record<TrackedNutrient, PersonalReference["type"]> = {
  energy: "estimated_requirement",
  protein: "recommended_intake",
  fibre: "recommended_intake",
  total_sugars: "personal_limit",
  added_sugars: "personal_limit",
  saturated_fat: "personal_limit",
  trans_fat: "personal_limit",
  sodium: "personal_limit",
};

export function MemberSheet({ initial, onSave, onClose, onDelete }: { initial?: Member; onSave: (d: MemberDraft) => Promise<void>; onClose: () => void; onDelete?: () => void }) {
  const [d, setD] = useState<MemberDraft>(
    () => initial ?? { name: "", ageBand: "adult", sex: "unspecified", colour: Math.floor(Math.random() * COLOURS.length), diet: "unspecified", allergens: [], healthNotes: [], references: [], consentAt: null, isSelf: false },
  );
  const [refDraft, setRefDraft] = useState<Partial<Record<TrackedNutrient, string>>>(() => Object.fromEntries((initial?.references ?? []).map((r) => [r.nutrientId, r.value])));
  const [origin, setOrigin] = useState<PersonalReference["origin"]>(initial?.references[0]?.origin ?? "self");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const needsConsent = isAdultBand(d.ageBand) && !d.isSelf;
  const suggested = new Set(d.healthNotes.flatMap((n) => NOTE_SUGGESTS[n]?.map((s) => s.nutrientId) ?? []));

  async function save() {
    const name = d.name.replace(/\s+/g, " ").trim().slice(0, 40);
    if (!name) return setError(t("fam.form.nameNeeded"));
    if (needsConsent && !d.consentAt) return setError(t("fam.form.consentNeeded"));
    const refs: PersonalReference[] = [];
    for (const id of TRACKED) {
      const raw = refDraft[id]?.trim();
      if (!raw) continue;
      if (!/^\d{1,5}(\.\d{1,3})?$/.test(raw) || Number(raw) <= 0) return setError(t("fam.form.badNumber", { nutrient: t(`nutrient.${id}`) }));
      // Sodium is entered in mg (as on labels and in doctors' advice) and stored in g.
      const value = id === "sodium" ? new Decimal(raw).div(1000).toString() : raw;
      const prev = initial?.references.find((r) => r.nutrientId === id);
      refs.push({ nutrientId: id, type: REF_TYPE_FOR[id], value, origin, setAt: prev && prev.value === value ? prev.setAt : new Date().toISOString() });
    }
    setSaving(true);
    try {
      await onSave({ ...d, name, references: refs, consentAt: needsConsent ? d.consentAt : null });
      onClose();
    } catch {
      setError(t("fam.form.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet title={t(initial ? "fam.form.editTitle" : "fam.form.addTitle")} onClose={onClose}>
      <TextField label={t("fam.form.name")} value={d.name} maxLength={40} onChange={(e) => setD({ ...d, name: e.target.value })} hint={t("fam.form.nameHint")} />
      <label className="mt-3 flex min-h-11 items-center gap-3 font-bold">
        <input type="checkbox" className="size-5 accent-[var(--color-primary)]" checked={d.isSelf} onChange={(e) => setD({ ...d, isSelf: e.target.checked })} />
        {t("fam.form.isSelf")}
      </label>
      <Chips label={t("fam.form.ageBand")} options={AGE_BANDS} value={[d.ageBand]} onChange={([v]) => setD({ ...d, ageBand: v })} keyPrefix="fam.age" />
      <Chips label={t("fam.form.sex")} options={SEXES} value={[d.sex]} onChange={([v]) => setD({ ...d, sex: v })} keyPrefix="fam.sex" />
      <Chips label={t("fam.form.diet")} options={DIETS} value={[d.diet]} onChange={([v]) => setD({ ...d, diet: v })} keyPrefix="fam.diet" />
      <Chips label={t("fam.form.allergens")} options={ALLERGENS} value={d.allergens} onChange={(v) => setD({ ...d, allergens: v })} multi keyPrefix="fam.allergen" />
      <Chips label={t("fam.form.notes")} options={HEALTH_NOTES} value={d.healthNotes} onChange={(v) => setD({ ...d, healthNotes: v })} multi keyPrefix="fam.note" />

      <fieldset className="mt-5 rounded-2xl border border-line bg-surface p-3">
        <legend className="px-1 text-[15px] font-extrabold">{t("fam.form.refsTitle")}</legend>
        <p className="text-[14px] text-ink-2">{t(isAdultBand(d.ageBand) ? "fam.form.refsNoteAdult" : "fam.form.refsNoteChild")}</p>
        <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label={t("fam.form.origin")}>
          {(["self", "doctor"] as const).map((o) => (
            <button key={o} type="button" role="radio" aria-checked={origin === o} onClick={() => setOrigin(o)} className={`pressable min-h-11 rounded-full border px-3.5 text-[14px] font-bold ${origin === o ? "border-primary bg-primary" : "border-line-strong bg-surface"}`}>
              {t(`fam.origin.${o}`)}
            </button>
          ))}
        </div>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {TRACKED.map((id) => (
            <label key={id} className={`rounded-xl p-2 ${suggested.has(id) ? "bg-accent-wash" : ""}`}>
              <span className="block text-[14px] font-bold">
                {t(`nutrient.${id}`)} · {t(`fam.refType.${REF_TYPE_FOR[id]}`)}
                {suggested.has(id) && <span className="font-normal text-accent-ink"> · {t("fam.form.suggested")}</span>}
              </span>
              <span className="mt-0.5 block text-[13px] leading-snug text-ink-2">{t(`fam.help.${id}`)}</span>
              {isAdultBand(d.ageBand) && <span className="mt-0.5 block text-[13px] leading-snug text-ink-3">{t(`fam.guide.${id}`)}</span>}
              <span className="mt-1 flex items-center gap-2">
                <input
                  inputMode="decimal"
                  value={refDraft[id] ?? ""}
                  onChange={(e) => setRefDraft({ ...refDraft, [id]: e.target.value.replace(/[^\d.]/g, "") })}
                  className="min-h-11 w-28 rounded-xl border border-line-strong bg-surface px-3 text-lg"
                  aria-label={`${t(`nutrient.${id}`)} ${t(`fam.refType.${REF_TYPE_FOR[id]}`)}`}
                />
                <span className="text-ink-2">{id === "sodium" ? t("fam.unit.mgDay") : canonicalUnit(id) === "kcal" ? t("fam.unit.kcalDay") : t("fam.unit.gDay")}</span>
              </span>
            </label>
          ))}
        </div>
        <p className="mt-2 text-[13px] text-ink-3">{t("fam.notMedical")}</p>
      </fieldset>

      {needsConsent && (
        <label className="mt-4 flex items-start gap-3 rounded-xl bg-info-wash p-3">
          <input type="checkbox" className="mt-1 size-5 accent-[var(--color-primary)]" checked={!!d.consentAt} onChange={(e) => setD({ ...d, consentAt: e.target.checked ? new Date().toISOString() : null })} />
          <span className="text-[15px]">{t("fam.form.consent", { name: d.name.trim() || t("fam.form.thisPerson") })}</span>
        </label>
      )}

      {error && (
        <p role="alert" className="mt-3 font-bold text-danger">
          {error}
        </p>
      )}
      <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
        <Button onClick={save} disabled={saving} className="sm:flex-1">
          {t("fam.form.save")}
        </Button>
        {onDelete && (
          <Button variant="danger" onClick={onDelete}>
            {t("fam.form.delete")}
          </Button>
        )}
      </div>
      <p className="mt-3 text-[13px] text-ink-3">{t("fam.deviceOnly")}</p>
    </Sheet>
  );
}
