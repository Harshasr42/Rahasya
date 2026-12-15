"use client";
// Add Family Member — ported from the approved Stitch screen (add_family_member/code.html). With ?id= it edits that
// member. Everything stays on this device. Focus choices are interests, never medical numbers; targets are only what
// the user types.
import { nameInput } from "@/lib/inputRules";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import Decimal from "decimal.js";
import { ConfirmDialog, Header, Page, Sym } from "@/components/ui";
import { Banner, SK } from "@/components/stitchKit";
import { initials, MEMBER_TINTS } from "@/components/FamilyParts";
import { t } from "@/lib/i18n";
import { addMember, deleteMember, liveMembers, updateMember, useFamily, type MemberDraft } from "@/family/store";
import { ALLERGENS, bandForAge, canonicalUnit, DIETS, isAdultBand, isChildBand, RELATIONS, SEXES, type HealthNote, type Member, type PersonalReference, type Relation, type TrackedNutrient } from "@/family/model";
import { NOTE_SUGGESTS } from "@/nutrition/references";

const s = (k: string) => t(`stitch.addFamilyMember.${k}`);

const FOCUS: { note: HealthNote | null; key: string; icon: string; tint: string }[] = [
  { note: "watching_sugar", key: "focusSugar", icon: "cookie", tint: "bg-soft-mint text-on-soft-mint" },
  { note: "watching_salt", key: "focusSodium", icon: "water_drop", tint: "bg-butter-yellow text-on-butter-yellow" },
  { note: "building_protein", key: "focusProtein", icon: "fitness_center", tint: "bg-soft-peach text-on-soft-peach" },
  { note: "watching_fat", key: "focusFat", icon: "opacity", tint: "bg-warning-container text-on-warning-container" },
  { note: "building_fibre", key: "focusFibre", icon: "spa", tint: "bg-soft-mint text-on-soft-mint" },
  { note: "balanced", key: "focusBalanced", icon: "balance", tint: "bg-lavender text-on-lavender" },
  { note: null, key: "focusNone", icon: "remove_circle_outline", tint: "bg-surface-container-low text-on-surface-variant" },
];
const DIET_ORDER = ["veg", "vegan", "egg", "nonveg", "unspecified", "jain"] as const satisfies readonly (typeof DIETS)[number][];
const ALLERGEN_ORDER = [...new Set(["peanut", "tree_nut", "milk", "wheat_gluten", "soy", ...ALLERGENS] as const)];

const TARGETS: { id: TrackedNutrient; type: PersonalReference["type"] }[] = [
  { id: "total_sugars", type: "personal_limit" },
  { id: "sodium", type: "personal_limit" },
  { id: "protein", type: "recommended_intake" },
  { id: "saturated_fat", type: "personal_limit" },
  { id: "fibre", type: "recommended_intake" },
  { id: "added_sugars", type: "personal_limit" },
  { id: "energy", type: "estimated_requirement" },
  { id: "trans_fat", type: "personal_limit" },
];

const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
/** A 128 px square JPEG of the chosen picture (EXIF dropped), small enough to keep with the profile. */
async function avatarDataUrl(file: File): Promise<string | null> {
  if (!file.type.startsWith("image/") || file.size > MAX_PHOTO_BYTES) return null;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const side = Math.min(bmp.width, bmp.height);
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    c.getContext("2d")!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 128, 128);
    bmp.close();
    return c.toDataURL("image/jpeg", 0.8);
  } catch {
    return null;
  }
}

function ageFromBirthDate(value: string, today = new Date()): number | null {
  const d = new Date(`${value}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  const before = today.getMonth() < d.getMonth() || (today.getMonth() === d.getMonth() && today.getDate() < d.getDate());
  return today.getFullYear() - d.getFullYear() - (before ? 1 : 0);
}

const chip = (on: boolean, size: "md" | "sm") =>
  `px-gutter-md py-gutter-xs rounded-full border font-label ${size === "md" ? "text-label-md" : "text-label-sm"} transition-colors duration-state-change ${on ? "bg-primary text-on-primary border-primary" : "bg-surface-container-low border-outline-variant text-on-surface"}`;
const field = "w-full rounded-md border border-outline-variant bg-surface px-gutter-md py-gutter-sm font-body text-body-md text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary";

function Section({ id, title, sub, children }: { id: string; title: string; sub?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-gutter-md">
      <div>
        <h2 id={id} className="font-headline text-headline-md text-on-surface">{title}</h2>
        {sub && <p className="font-body text-body-sm text-on-surface-variant leading-relaxed">{sub}</p>}
      </div>
      {children}
    </section>
  );
}

function MemberForm({ initial, count, self = false }: { initial: Member | null; count: number; self?: boolean }) {
  const router = useRouter();
  const [name, setName] = useState(initial?.name ?? "");
  const [useDob, setUseDob] = useState(false);
  const [age, setAge] = useState(initial?.age != null ? String(initial.age) : "");
  const [dob, setDob] = useState("");
  const [sex, setSex] = useState(initial?.sex ?? "unspecified");
  const [relation, setRelation] = useState<Relation | "">(initial?.relationship ?? (initial?.isSelf || self ? "self" : ""));
  const [diet, setDiet] = useState(initial?.diet ?? "unspecified");
  const [allergens, setAllergens] = useState(initial?.allergens ?? []);
  const [other, setOther] = useState(initial?.otherAvoid ?? []);
  const [otherDraft, setOtherDraft] = useState("");
  const [notes, setNotes] = useState<HealthNote[]>(initial?.healthNotes ?? []);
  const [noFocus, setNoFocus] = useState(false);
  const [photo, setPhoto] = useState(initial?.photo ?? null);
  const [photoError, setPhotoError] = useState(false);
  const [targetsOpen, setTargetsOpen] = useState(false);
  const [targets, setTargets] = useState<Partial<Record<TrackedNutrient, string>>>(() =>
    Object.fromEntries((initial?.references ?? []).map((r) => [r.nutrientId, r.nutrientId === "sodium" ? new Decimal(r.value).mul(1000).toString() : r.value])),
  );
  const [origin, setOrigin] = useState<PersonalReference["origin"]>(initial?.references[0]?.origin ?? "self");
  const [consentAt, setConsentAt] = useState(initial?.consentAt ?? null);
  const [error, setError] = useState<{ field: "name" | "age" | "form"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<Member | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const years = useDob ? (dob ? ageFromBirthDate(dob) : null) : age === "" ? null : Number(age);
  // An edit that leaves the age box empty keeps the band an older record already had.
  const band = years != null ? bandForAge(years) : initial && initial.age == null ? initial.ageBand : "unknown";
  const needsConsent = relation !== "self" && !isChildBand(band);
  const suggested = new Set(notes.flatMap((n) => NOTE_SUGGESTS[n]?.map((x) => x.nutrientId) ?? []));
  const colour = initial?.colour ?? count % MEMBER_TINTS.length;

  function addOther() {
    const v = otherDraft.replace(/\s+/g, " ").trim().slice(0, 30);
    if (v && other.length < 10 && !other.some((x) => x.toLowerCase() === v.toLowerCase())) setOther([...other, v]);
    setOtherDraft("");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const clean = name.replace(/\s+/g, " ").trim().slice(0, 40);
    if (!clean) return setError({ field: "name", text: s("errNameRequired") });
    if ((useDob ? dob : age) !== "" && (years == null || !Number.isInteger(years) || years < 1 || years > 120)) return setError({ field: "age", text: s("errAgeInvalid") });
    if (needsConsent && !consentAt) return setError({ field: "form", text: t("fam.form.consentNeeded") });
    const references: PersonalReference[] = [];
    for (const { id, type } of TARGETS) {
      const raw = targets[id]?.trim();
      if (!raw) continue;
      if (!/^\d{1,5}(\.\d{1,3})?$/.test(raw) || Number(raw) <= 0) return setError({ field: "form", text: t("fam.form.badNumber", { nutrient: t(`nutrient.${id}`) }) });
      // Sodium is typed in mg (as on labels) and stored in g.
      const value = id === "sodium" ? new Decimal(raw).div(1000).toString() : raw;
      const prev = initial?.references.find((r) => r.nutrientId === id);
      references.push({ nutrientId: id, type, value, origin, setAt: prev && prev.value === value ? prev.setAt : new Date().toISOString() });
    }
    const draft: MemberDraft = {
      name: clean,
      ageBand: band,
      age: years,
      sex,
      relationship: relation === "" ? null : relation,
      isSelf: relation === "self",
      colour,
      diet,
      allergens,
      otherAvoid: other,
      healthNotes: notes,
      references,
      photo,
      consentAt: needsConsent ? consentAt : null,
    };
    setBusy(true);
    try {
      if (initial) {
        await updateMember(initial.id, draft);
        router.push(`/family/member?id=${encodeURIComponent(initial.id)}`);
      } else {
        setCreated(await addMember(draft));
        setError(null);
        window.scrollTo(0, 0);
      }
    } catch {
      setError({ field: "form", text: t("fam.form.saveFailed") });
    } finally {
      setBusy(false);
    }
  }

  if (created)
    return (
      <Banner
        tone="success"
        icon="check_circle"
        title={t("p4.profileCreated", { name: created.name })}
        actions={
          <>
            <Link href="/family" className={SK.pillPrimary}>{s("backToFamilyBtn")}</Link>
            <Link href={`/family/member?id=${encodeURIComponent(created.id)}`} className={SK.pillOutline}>{t("stitch.familyLens.viewProfile")}</Link>
          </>
        }
      >
        {created.references.length === 0 ? t("p4.targetsSkipped") : null}
      </Banner>
    );

  return (
    <>
      <form onSubmit={submit} noValidate className="flex flex-col gap-section">
        <Section id="sec1-heading" title={s("sec1Title")}>
          <article className={`${SK.card} flex flex-col gap-gutter-md`}>
            <div className="flex items-center gap-gutter-md">
              <div className={`w-16 h-16 rounded-full ${initial ? MEMBER_TINTS[colour % MEMBER_TINTS.length] : "bg-lavender text-on-lavender"} flex items-center justify-center shrink-0 overflow-hidden`}>
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- small on-device data URL
                  <img src={photo} alt="" className="w-full h-full object-cover" />
                ) : (
                  <span className="font-headline text-title-lg" aria-hidden="true">{name.trim() ? initials(name) : "?"}</span>
                )}
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label className="inline-flex items-center gap-gutter-xs self-start px-gutter-md py-gutter-xs rounded-full bg-surface-container-low border border-outline-variant text-on-surface font-label text-label-md cursor-pointer hover:bg-primary-container focus-within:ring-2 focus-within:ring-primary">
                  <Sym name="photo_camera" className="text-[16px]" />
                  <span>{s("uploadPhotoBtn")}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      const url = await avatarDataUrl(file);
                      setPhotoError(!url);
                      if (url) setPhoto(url);
                    }}
                  />
                </label>
                {photoError ? (
                  <span role="alert" className="font-body text-body-sm text-error">{t("p4.photoFailed")}</span>
                ) : photo ? (
                  <button type="button" className="self-start font-label text-label-sm text-primary hover:underline" onClick={() => setPhoto(null)}>{t("p4.photoRemove")}</button>
                ) : (
                  <span className="font-body text-body-sm text-on-surface-variant">{s("photoHint")}</span>
                )}
              </div>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="fullName" className="font-label text-label-md text-on-surface">
                <span>{s("fieldFullName")}</span> <span className="text-error" aria-hidden="true">*</span>
              </label>
              <input id="fullName" type="text" required maxLength={40} value={name} onChange={(e) => setName(nameInput(e.target.value, 40))} placeholder={t("p4.namePlaceholder")} aria-invalid={error?.field === "name"} className={field} />
              {error?.field === "name" && <p role="alert" className="font-body text-body-sm text-error">{error.text}</p>}
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between">
                <label htmlFor="ageOrDob" className="font-label text-label-md text-on-surface">{useDob ? t("p4.birthDate") : s("fieldAge")}</label>
                <button type="button" className="font-label text-label-sm text-primary hover:underline" onClick={() => (setUseDob(!useDob), setError(null))}>
                  {useDob ? t("p4.useAge") : s("useDobBtn")}
                </button>
              </div>
              {useDob ? (
                <input id="ageOrDob" type="date" value={dob} onChange={(e) => setDob(e.target.value)} className={field} />
              ) : (
                <input id="ageOrDob" inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value.replace(/[^\d-]/g, "").slice(0, 4))} placeholder={t("p4.agePlaceholder")} className={`${field} tabular-nums`} />
              )}
              {error?.field === "age" && <p role="alert" className="font-body text-body-sm text-error">{error.text}</p>}
            </div>
            <div className="grid grid-cols-2 gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="genderSelect" className="font-label text-label-md text-on-surface">{s("fieldGender")}</label>
                <select id="genderSelect" value={sex} onChange={(e) => setSex(e.target.value as typeof sex)} className={field}>
                  {["unspecified", ...SEXES.filter((x) => x !== "unspecified")].map((x) => (
                    <option key={x} value={x}>{t(`fam.sex.${x}`)}</option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="relationSelect" className="font-label text-label-md text-on-surface">{s("fieldRelation")}</label>
                <select id="relationSelect" value={relation} onChange={(e) => setRelation(e.target.value as Relation | "")} className={field}>
                  <option value="">{t("p4.optional")}</option>
                  {RELATIONS.map((x) => (
                    <option key={x} value={x}>{t(`fam.relation.${x}`)}</option>
                  ))}
                </select>
              </div>
            </div>
          </article>
        </Section>

        <Section id="sec2-heading" title={s("sec2Title")} sub={s("sec2Sub")}>
          <article className={`${SK.card} flex flex-col gap-gutter-lg`}>
            <div className="flex flex-col gap-gutter-sm">
              <span className="font-label text-label-md text-on-surface">{s("dietChooseOne")}</span>
              <div className="flex flex-wrap gap-gutter-sm" role="radiogroup" aria-label={s("dietChooseOne")}>
                {DIET_ORDER.map((d) => (
                  <button key={d} type="button" role="radio" aria-checked={diet === d} onClick={() => setDiet(d)} className={chip(diet === d, "md")}>
                    {t(d === "unspecified" ? "stitch.addFamilyMember.dietNone" : `fam.diet.${d}`)}
                  </button>
                ))}
              </div>
            </div>
            <div className="pt-gutter-md border-t border-outline-variant flex flex-col gap-gutter-sm">
              <div>
                <span className="font-label text-label-md text-on-surface block">{s("allergyLabel")}</span>
                <span className="font-body text-body-sm text-on-surface-variant">{s("allergyHint")}</span>
              </div>
              <div className="flex flex-wrap gap-gutter-xs">
                {ALLERGEN_ORDER.map((a) => {
                  const on = allergens.includes(a);
                  return (
                    <button key={a} type="button" aria-pressed={on} onClick={() => setAllergens(on ? allergens.filter((x) => x !== a) : [...allergens, a])} className={chip(on, "sm")}>
                      {t(`fam.allergen.${a}`)}
                    </button>
                  );
                })}
                {other.map((o) => (
                  <button key={o} type="button" aria-pressed onClick={() => setOther(other.filter((x) => x !== o))} aria-label={t("p4.removeRestriction", { name: o })} className={chip(true, "sm")}>
                    {o} ×
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-gutter-sm pt-gutter-xs">
                <input
                  type="text"
                  value={otherDraft}
                  maxLength={30}
                  onChange={(e) => setOtherDraft(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addOther())}
                  placeholder={t("p4.restrictionPlaceholder")}
                  aria-label={t("p4.restrictionPlaceholder")}
                  className="flex-1 min-w-0 rounded-md border border-outline-variant bg-surface px-gutter-md py-gutter-xs font-body text-body-sm text-on-surface focus:border-primary focus:outline-none"
                />
                <button type="button" onClick={addOther} className="px-gutter-md py-gutter-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-md shrink-0 hover:bg-sage-green">{s("addBtn")}</button>
              </div>
            </div>
          </article>
        </Section>

        <Section id="sec3-heading" title={s("sec3Title")} sub={s("sec3Sub")}>
          <div className="grid grid-cols-1 gap-gutter-sm">
            {FOCUS.map((f) => {
              const on = f.note ? notes.includes(f.note) : noFocus && notes.length === 0;
              return (
                <button
                  key={f.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    if (!f.note) return (setNotes([]), setNoFocus(!on));
                    setNoFocus(false);
                    setNotes(on ? notes.filter((n) => n !== f.note) : [...notes, f.note]);
                  }}
                  className={`text-left border rounded-lg p-gutter-md flex items-center gap-gutter-md transition-colors duration-state-change ${on ? "bg-primary-container border-primary" : "bg-surface-container-lowest border-outline-variant hover:border-sage-green"}`}
                >
                  <span className={`w-10 h-10 rounded-full ${f.tint} flex items-center justify-center shrink-0`}>
                    <Sym name={f.icon} className="text-[20px]" />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block font-headline text-title-md text-on-surface">{s(f.key)}</span>
                    <span className="block font-body text-body-sm text-on-surface-variant">{s(`${f.key}Sub`)}</span>
                  </span>
                  <Sym name={on ? "check_box" : "check_box_outline_blank"} className={`text-[22px] ${on ? "text-primary" : "text-outline"}`} />
                </button>
              );
            })}
          </div>
        </Section>

        <section aria-labelledby="sec4-heading" className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-sm">
            <div>
              <h2 id="sec4-heading" className="font-headline text-headline-md text-on-surface">{s("sec4Title")}</h2>
              <p className="font-body text-body-sm text-on-surface-variant">{s("sec4Sub")}</p>
            </div>
            <button type="button" aria-expanded={targetsOpen} onClick={() => setTargetsOpen(!targetsOpen)} className="px-gutter-md py-gutter-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-md shrink-0 hover:bg-sage-green">
              {s(targetsOpen ? "hideBtn" : "configureBtn")}
            </button>
          </div>
          {targetsOpen && (
            <div className={`${SK.card} flex flex-col gap-gutter-md`}>
              <p className="font-body text-body-sm text-on-surface-variant leading-relaxed">{s("targetsNote")}</p>
              <p className="font-body text-body-sm text-on-surface-variant">{t(isAdultBand(band) ? "fam.form.refsNoteAdult" : "fam.form.refsNoteChild")}</p>
              <div className="flex flex-wrap gap-gutter-xs" role="radiogroup" aria-label={t("fam.form.origin")}>
                {(["self", "doctor"] as const).map((o) => (
                  <button key={o} type="button" role="radio" aria-checked={origin === o} onClick={() => setOrigin(o)} className={chip(origin === o, "sm")}>{t(`fam.origin.${o}`)}</button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-gutter-md">
                {TARGETS.map(({ id, type }) => (
                  <label key={id} className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm text-on-surface">
                      {t(`nutrient.${id}`)} ({id === "sodium" ? "mg" : canonicalUnit(id)}) · {t(`fam.refType.${type}`)}
                      {suggested.has(id) && <span className="text-primary"> · {t("fam.form.suggested")}</span>}
                    </span>
                    <input
                      inputMode="decimal"
                      value={targets[id] ?? ""}
                      placeholder={t("p4.optional")}
                      onChange={(e) => setTargets({ ...targets, [id]: e.target.value.replace(/[^\d.-]/g, "").slice(0, 9) })}
                      className="min-w-0 rounded-md border border-outline-variant bg-surface px-gutter-sm py-gutter-xs font-body text-body-md tabular-nums"
                    />
                    <span className="font-body text-body-sm text-on-surface-variant">{t(`fam.help.${id}`)}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </section>

        {needsConsent && (
          <label className="flex items-start gap-gutter-sm rounded-xl bg-primary-container text-on-primary-container p-gutter-lg">
            <input type="checkbox" className="mt-0.5 size-5 accent-[var(--color-primary)]" checked={!!consentAt} onChange={(e) => setConsentAt(e.target.checked ? new Date().toISOString() : null)} />
            <span className="font-body text-body-sm">{t("fam.form.consent", { name: name.trim() || t("fam.form.thisPerson") })}</span>
          </label>
        )}

        <div className="bg-surface-container-low border border-outline-variant rounded-xl p-gutter-lg flex items-start gap-gutter-sm">
          <Sym name="lock" className="text-primary text-[20px] shrink-0 mt-0.5" />
          <p className="font-body text-body-sm text-on-surface-variant">{s("privacyText")} {t("fam.deviceOnly")}</p>
        </div>

        {error?.field === "form" && <p role="alert" className="font-body text-body-md text-error">{error.text}</p>}
        <div className="flex flex-col gap-gutter-sm">
          <button type="submit" disabled={busy} className={SK.primary}>{initial ? t("fam.form.save") : s("createProfileBtn")}</button>
          <Link href={initial ? `/family/member?id=${encodeURIComponent(initial.id)}` : "/family"} className={SK.secondary}>{s("cancelBtn")}</Link>
          {initial && (
            <button type="button" className="w-full py-gutter-sm font-label text-label-md text-error hover:underline" onClick={() => setConfirmDelete(true)}>{t("fam.form.delete")}</button>
          )}
        </div>
      </form>
      {confirmDelete && initial && (
        <ConfirmDialog
          destructive
          title={t("fam.deleteTitle", { name: initial.name })}
          body={t("fam.deleteBody")}
          confirmLabel={t("fam.deleteConfirm")}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={async () => {
            await deleteMember(initial.id);
            router.push("/family");
          }}
        />
      )}
    </>
  );
}

export function AddMember() {
  const params = useSearchParams();
  const id = params.get("id");
  const fam = useFamily();
  const members = liveMembers(fam);
  const initial = id ? (members.find((m) => m.id === id) ?? null) : null;
  const title = initial ? t("fam.form.editTitle") : s("headerTitle");
  return (
    <>
      <Header title={title} back={{ href: initial ? `/family/member?id=${encodeURIComponent(initial.id)}` : "/family", label: s("backToFamilyBtn") }} />
      <Page pad={184}>
        {!initial && !id && (
          <section>
            <article className="bg-primary-container border border-sage-green rounded-xl p-gutter-lg flex items-center gap-gutter-md">
              <div className="w-12 h-12 rounded-full bg-surface-container-lowest flex items-center justify-center shrink-0">
                <Sym name="family_restroom" className="text-primary text-[26px]" />
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <h2 className="font-headline text-title-lg text-on-primary-container">{s("introTitle")}</h2>
                <p className="font-body text-body-sm text-on-primary-container">{s("introSubtitle")}</p>
              </div>
            </article>
          </section>
        )}
        {!fam.ready ? (
          <span className="skeleton block h-64 rounded-xl" aria-busy="true" />
        ) : id && !initial ? (
          <Banner tone="warning" icon="info" title={t("fam.memberGone")} actions={<Link href="/family" className={SK.pillPrimary}>{t("fam.backToFamily")}</Link>} />
        ) : (
          <MemberForm key={initial?.id ?? "new"} initial={initial} count={members.length} self={params.get("self") === "1" && !members.some((m) => m.isSelf)} />
        )}
      </Page>
    </>
  );
}
