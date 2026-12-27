"use client";
// "For your family" on the basket page. Members saved on this phone are checked at once. A visitor with none taps what they
// avoid; that stays in this page's memory until they save it as a member. Nothing here is ever sent or put in a link.
import { useMemo, useState } from "react";
import { familyCheck, type FamilyRow, type Finding, type FitMemberIn } from "@/family/basketFit";
import { fitLine } from "@/family/fitText";
import { bandForAge, type Allergen, type Diet } from "@/family/model";
import { addMember, liveMembers, useFamily } from "@/family/store";
import { nameInput } from "@/lib/inputRules";
import { t } from "@/lib/i18n";
import type { CheckItem } from "@/retail/basketItems";
import { MEMBER_TINTS } from "./FamilyParts";
import { SK } from "./stitchKit";
import { Button, Expander, Sym, TextField } from "./ui";

const AVOID: Allergen[] = ["peanut", "milk", "wheat_gluten", "tree_nut", "egg", "soy"];
const DIET: Diet[] = ["veg", "jain"];

export function BasketFamily({ checks }: { checks: CheckItem[] }) {
  const fam = useFamily();
  const members = liveMembers(fam);
  const [allergens, setAllergens] = useState<Allergen[]>([]);
  const [diet, setDiet] = useState<Diet>("unspecified");
  const [child, setChild] = useState(false);
  const chose = allergens.length > 0 || diet !== "unspecified" || child;
  const rows = useMemo(() => {
    // "For a child": the label's own warnings for children. The age itself is asked only when saving.
    const visitor: FitMemberIn = { id: "visitor", name: t("bshare.p3.you"), ageBand: child ? "child_4_8" : "unknown", diet, allergens, references: [], age: null };
    return familyCheck(checks, members.length ? members : chose ? [visitor] : []);
  }, [checks, members, allergens, diet, child, chose]);
  const chip = (on: boolean) => `pressable min-h-11 rounded-full border px-gutter-lg font-label text-label-lg ${on ? "border-primary bg-primary text-on-primary" : "border-line-strong bg-white text-on-surface"}`;

  if (!fam.ready) return null;
  return (
    <section aria-labelledby="fam-h" className={SK.card}>
      <h2 id="fam-h" className={SK.h2}>
        {t(members.length ? "bshare.p3.family" : "bshare.p3.avoidQ")}
      </h2>
      {members.length === 0 && (
        <div role="group" aria-labelledby="fam-h" className="mt-gutter-sm flex flex-wrap gap-gutter-sm">
          {AVOID.map((a) => (
            <button key={a} type="button" aria-pressed={allergens.includes(a)} onClick={() => setAllergens(allergens.includes(a) ? allergens.filter((x) => x !== a) : [...allergens, a])} className={chip(allergens.includes(a))}>
              {t(`fam.allergen.${a}`)}
            </button>
          ))}
          {DIET.map((d) => (
            <button key={d} type="button" aria-pressed={diet === d} onClick={() => setDiet(diet === d ? "unspecified" : d)} className={chip(diet === d)}>
              {t(`fam.diet.${d}`)}
            </button>
          ))}
          <button type="button" aria-pressed={child} onClick={() => setChild(!child)} className={chip(child)}>
            {t("bshare.p3.child")}
          </button>
        </div>
      )}
      {rows.length > 0 && (
        <ul aria-label={t("bshare.familyResult")} aria-live="polite" className="mt-gutter-md space-y-gutter-md">
          {rows.map((r) => (
            <Result key={r.memberId} row={r} />
          ))}
        </ul>
      )}
      <p className="mt-gutter-sm text-[14px] text-ink-2">{rows.length ? `${t("fit.note")} ${t("bshare.onDevice")}` : t("bshare.p3.stays")}</p>
      {members.length === 0 && chose && <SaveMember key={String(child)} allergens={allergens} diet={diet} child={child} />}
    </section>
  );
}

function Result({ row: r }: { row: FamilyRow }) {
  const list = (kind: "avoid" | "check", xs: Finding[]) =>
    xs.length > 0 && (
      <div data-fit={kind} className={`mt-gutter-sm rounded-xl p-gutter-md ${kind === "avoid" ? "bg-error-container text-on-error-container" : "bg-warning-container text-on-warning-container"}`}>
        <p className="flex items-center gap-gutter-xs font-bold">
          <Sym name={kind === "avoid" ? "error" : "info"} className="text-[18px]" />
          {t(`fit.state.${kind}`)} ({xs.length})
        </p>
        <ul>
          {xs.map((f, n) => (
            <li key={n} className="mt-1 break-words text-[15px]">
              <b>{f.name}</b>. {fitLine(f.reason)}
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <li>
      <p className="font-headline text-title-md">{r.name}</p>
      {list("avoid", r.avoid)}
      {list("check", r.check)}
      {r.unchecked.length > 0 && (
        <div data-fit="unchecked" className="mt-gutter-sm rounded-xl border border-line-strong px-gutter-md">
          <Expander label={t("bshare.p3.unchecked", { n: r.unchecked.length })}>
            <p className="break-words">{r.unchecked.join(", ")}</p>
          </Expander>
        </div>
      )}
      {r.fits > 0 && (
        <p data-fit="fits" className="mt-gutter-sm">
          {t("bshare.fits", { n: r.fits })}
        </p>
      )}
    </li>
  );
}

function SaveMember({ allergens, diet, child }: { allergens: Allergen[]; diet: Diet; child: boolean }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [age, setAge] = useState("");
  const [me, setMe] = useState(true);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!open)
    return (
      <Button variant="secondary" className="mt-gutter-md w-full" onClick={() => setOpen(true)}>
        {t("bshare.p3.saveMember")}
      </Button>
    );
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const clean = name.replace(/\s+/g, " ").trim();
    const years = child ? Number(age) : null;
    const now = new Date().toISOString();
    if (!clean) return setError(t("stitch.addFamilyMember.errNameRequired"));
    if (child && (!Number.isInteger(years) || years! < 1 || years! > 17)) return setError(t("bshare.p3.childAge"));
    if (!child && !me && !consent) return setError(t("fam.form.consentNeeded"));
    const ageBand = bandForAge(years);
    setBusy(true);
    try {
      await addMember({ name: clean, ageBand, age: years, sex: "unspecified", colour: Math.floor(Math.random() * MEMBER_TINTS.length), diet, allergens, healthNotes: [], references: [], photo: null, otherAvoid: [], relationship: child ? "child" : me ? "self" : null, isSelf: !child && me, consentAt: !child && !me ? now : null });
    } catch {
      setError(t("fam.form.saveFailed"));
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} noValidate className="mt-gutter-md flex flex-col gap-gutter-sm">
      <TextField label={t("stitch.addFamilyMember.fieldFullName")} value={name} maxLength={40} autoComplete="off" onChange={(e) => (setName(nameInput(e.target.value, 40)), setError(null))} />
      {child ? (
        <TextField label={t("bshare.p3.age")} inputMode="numeric" value={age} onChange={(e) => (setAge(e.target.value.replace(/\D/g, "").slice(0, 2)), setError(null))} />
      ) : (
        <label className="flex min-h-11 items-center gap-3 font-bold">
          <input type="checkbox" className="size-5 accent-[var(--color-primary)]" checked={me} onChange={(e) => setMe(e.target.checked)} />
          {t("fam.relation.self")}
        </label>
      )}
      {!child && !me && (
        <label className="flex min-h-11 items-start gap-3 text-[15px]">
          <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--color-primary)]" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          {t("fam.form.consent", { name: name.trim() || t("fam.form.thisPerson") })}
        </label>
      )}
      {error && (
        <p role="alert" className="font-bold text-danger">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy}>
        {t("retail.c.save")}
      </Button>
    </form>
  );
}
