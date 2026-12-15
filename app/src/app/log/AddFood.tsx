"use client";
// Add Food — ported from the approved Stitch screen (add_food/code.html). Together with Calculate Portion's button this
// is the only way food is logged, and only after the confirmation step.
import { decimalInput, nameInput } from "@/lib/inputRules";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Header, Page, Sheet, Sym } from "@/components/ui";
import { Banner, SK } from "@/components/stitchKit";
import { MemberAvatar } from "@/components/FamilyParts";
import { useApp } from "@/components/AppState";
import { t } from "@/lib/i18n";
import { portionLabel, sourceLabel } from "@/lib/labels";
import type { Current } from "@/lib/productView";
import { defaultChip, portionChips, portionKinds } from "@/nutrition/portion";
import { amountsFor } from "@/family/amounts";
import { amountText } from "@/family/focus";
import { HOMEMADE_FIELDS, HOMEMADE_UNITS, homemadePortion, homemadeRecords, isAmount, type HomemadeUnit } from "@/family/homemade";
import { addToToday, findDuplicate, liveMembers, useFamily, type LogInput } from "@/family/store";
import { localDay, type TrackedNutrient } from "@/family/model";
import type { NutrientId, NutrientRecord, Portion } from "@/types/nutrition";
import { nameOf, ScannedPanel, SearchPanel } from "./FoodSources";

const s = (k: string) => t(`stitch.addFood.${k}`);

type Method = "scanned" | "search" | "homemade";
type Unit = HomemadeUnit | "pack";
const PREVIEW: TrackedNutrient[] = ["energy", "total_sugars", "added_sugars", "sodium", "protein", "saturated_fat", "fibre"];
const MEALS = ["breakfast", "lunch", "snacks", "dinner"] as const;
const field = "rounded-xl border border-outline-variant bg-surface px-gutter-md py-gutter-sm font-body text-body-md text-on-surface focus:border-primary focus:ring-1 focus:ring-primary min-w-0";

function Section({ title, sub, aside, children }: { title: string; sub?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-gutter-sm">
      <div className="flex items-center justify-between gap-gutter-sm">
        <div>
          <h2 className="font-headline text-headline-md text-on-surface">{title}</h2>
          {sub && <p className="font-body text-body-sm text-on-surface-variant">{sub}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

interface Homemade {
  name: string;
  meal: (typeof MEALS)[number] | null;
  parts: { name: string; qty: string }[];
  values: Partial<Record<NutrientId, string>>;
}

function HomemadeForm({ value, onChange, unit }: { value: Homemade; onChange: (v: Homemade) => void; unit: HomemadeUnit }) {
  const [part, setPart] = useState({ name: "", qty: "" });
  function addPart() {
    if (!part.name.trim() || value.parts.length >= 10) return;
    onChange({ ...value, parts: [...value.parts, { name: part.name.trim(), qty: part.qty.trim() }] });
    setPart({ name: "", qty: "" });
  }
  const small = "min-w-0 rounded-lg border border-outline-variant bg-surface px-gutter-sm py-gutter-xs font-body text-body-sm";
  return (
    <div className={`${SK.card} flex flex-col gap-gutter-md`}>
      <label className="flex flex-col gap-gutter-xs">
        <span className="font-label text-label-sm text-on-surface-variant">{s("hmNameLabel")}</span>
        <input type="text" maxLength={80} value={value.name} onChange={(e) => onChange({ ...value, name: nameInput(e.target.value, 80) })} placeholder={t("p4.foodPlaceholder")} className={field} />
      </label>
      <div className="flex flex-col gap-gutter-xs">
        <span className="font-label text-label-sm text-on-surface-variant">{s("hmMealLabel")}</span>
        <div className="flex flex-wrap gap-gutter-xs" role="radiogroup" aria-label={s("hmMealLabel")}>
          {MEALS.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={value.meal === m} onClick={() => onChange({ ...value, meal: value.meal === m ? null : m })} className={`px-gutter-md py-gutter-xs rounded-full border font-label text-label-sm ${value.meal === m ? "bg-primary text-on-primary border-primary" : "bg-surface-container-low border-outline-variant text-on-surface"}`}>
              {t(`p4.meal.${m}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-gutter-xs">
        <span className="font-label text-label-sm text-on-surface-variant">{s("hmIngredientsLabel")}</span>
        {value.parts.map((p, i) => (
          <div key={`${p.name}-${i}`} className="flex items-center justify-between gap-gutter-sm font-body text-body-sm">
            <span className="min-w-0 break-words">{p.name} {p.qty}</span>
            <button type="button" aria-label={t("p4.removeRestriction", { name: p.name })} className="text-primary font-label" onClick={() => onChange({ ...value, parts: value.parts.filter((_, j) => j !== i) })}>×</button>
          </div>
        ))}
        <div className="flex items-center gap-gutter-xs">
          <input type="text" maxLength={40} value={part.name} onChange={(e) => setPart({ ...part, name: nameInput(e.target.value, 40) })} placeholder={t("p4.ingredientPlaceholder")} aria-label={t("p4.ingredientPlaceholder")} className={`${small} flex-1`} />
          <input type="text" maxLength={20} value={part.qty} onChange={(e) => setPart({ ...part, qty: nameInput(e.target.value, 20) })} placeholder={t("p4.qtyPlaceholder")} aria-label={t("p4.qtyPlaceholder")} className={`${small} w-24`} />
          <button type="button" className="px-gutter-md py-gutter-xs rounded-lg bg-primary-container text-on-primary-container font-label text-label-sm shrink-0" onClick={addPart}>{s("hmAddIngBtn")}</button>
        </div>
      </div>
      <div className="flex flex-col gap-gutter-xs">
        <span className="font-label text-label-sm text-on-surface-variant">{s("hmNutrientsHint")}</span>
        <span className="font-body text-body-sm text-on-surface-variant">{unit === "g" || unit === "ml" ? t("p4.per100", { unit }) : t("p4.perOne", { unit: t(`p4.unit.${unit}`) })}</span>
        <div className="grid grid-cols-2 gap-gutter-sm">
          {HOMEMADE_FIELDS.map((f) => (
            <label key={f.id} className="flex flex-col gap-gutter-xs">
              <span className="font-body text-body-sm text-on-surface-variant">{t(`nutrient.${f.id}`)} ({f.unit})</span>
              <input inputMode="decimal" value={value.values[f.id] ?? ""} onChange={(e) => onChange({ ...value, values: { ...value.values, [f.id]: decimalInput(e.target.value) } })} placeholder={t("p4.unavailable")} className={`${small} tabular-nums`} />
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
/** A minute of slack for the form being filled in. */
const inFuture = (d: Date) => d.getTime() > Date.now() + 60_000;

export function AddFood() {
  const params = useSearchParams();
  const router = useRouter();
  const fam = useFamily();
  const members = liveMembers(fam);
  const { ready, data, update } = useApp();
  const memberId = data.checkingFor;
  const member = members.find((m) => m.id === memberId) ?? null;

  const [method, setMethod] = useState<Method>("scanned");
  const [product, setProduct] = useState<Current | null>(null);
  const [home, setHome] = useState<Homemade>({ name: "", meal: null, parts: [], values: {} });
  const [quantity, setQuantity] = useState("1");
  const [unit, setUnit] = useState<Unit>("serving");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "warning" | "error"; title: string } | null>(null);

  // A member named in the link wins; otherwise the app's current "checking for" member is kept.
  useEffect(() => {
    const asked = params.get("member");
    if (ready && asked && data.checkingFor !== asked) update({ checkingFor: asked });
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const id = setTimeout(() => {
      const now = new Date(); // after mount only: the prerender has no clock
      setDate(localDay(now));
      setTime(`${pad(now.getHours())}:${pad(now.getMinutes())}`);
    }, 0);
    return () => clearTimeout(id);
  }, []);

  function choose(c: Current) {
    setProduct(c);
    setNotice(null);
    const p: Portion = (c.scanId === data.scan?.scanId ? data.portions.quick : null) ?? defaultChip(portionChips(c.nutrients))?.portion ?? { kind: "servings", count: "1" };
    setUnit(p.kind === "quantity" ? p.unit : p.kind === "pieces" ? "piece" : p.kind === "pack" ? "pack" : "serving");
    setQuantity(p.kind === "quantity" ? p.value : p.kind === "pack" ? p.fraction : p.count);
  }
  // As in the export, the product in hand is already selected when the screen opens. Selecting never logs.
  useEffect(() => {
    if (!ready || !data.scan?.nutrients.length) return;
    const id = setTimeout(() => choose(data.scan!), 0);
    return () => clearTimeout(id);
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  function switchTo(m: Method) {
    setMethod(m);
    setProduct(null);
    setNotice(null);
    setUnit("serving");
    setQuantity("1");
  }

  const homemade = method === "homemade";
  const units: Unit[] = useMemo(() => {
    if (homemade) return [...HOMEMADE_UNITS];
    if (!product) return ["serving"];
    const list = portionKinds(product.nutrients).map((k): Unit => (k.kind === "quantity" ? (k.unit ?? "g") : k.kind === "pieces" ? "piece" : k.kind === "pack" ? "pack" : "serving"));
    return list.length ? [...new Set(list)] : ["serving"];
  }, [homemade, product]);
  const usedUnit = units.includes(unit) ? unit : units[0];
  const quantityOk = isAmount(quantity) && Number(quantity) > 0;

  const entry = useMemo(() => {
    const q = quantityOk ? quantity : "0";
    if (homemade) {
      const clean = home.name.replace(/\s+/g, " ").trim().slice(0, 80);
      if (!clean) return null;
      const ref = `home:${clean.toLowerCase()}`;
      const records = homemadeRecords(ref, home.values, usedUnit as HomemadeUnit, new Date(0).toISOString());
      return { label: clean, ref, source: t("p4.homemadeSource"), records, portion: homemadePortion(usedUnit as HomemadeUnit, q) };
    }
    if (!product) return null;
    const portion: Portion =
      usedUnit === "g" || usedUnit === "ml" ? { kind: "quantity", value: q, unit: usedUnit } : usedUnit === "piece" ? { kind: "pieces", count: q } : usedUnit === "pack" ? { kind: "pack", fraction: q } : { kind: "servings", count: q };
    return { label: nameOf(product), ref: product.scanId, source: product.nutrients[0] ? sourceLabel(product.nutrients[0].source) : t("p4.noNutrition"), records: product.nutrients as NutrientRecord[], portion };
  }, [homemade, home, usedUnit, quantity, quantityOk, product]);

  const amounts = entry && quantityOk ? amountsFor(entry.records, entry.portion) : null;
  const portionText = !entry ? "" : homemade && usedUnit !== "g" && usedUnit !== "ml" ? `${quantity} ${t(`p4.unit.${usedUnit}`)}` : portionLabel(entry.portion);
  const when = date && time ? new Date(`${date}T${time}`) : null;

  function input(): LogInput | null {
    if (!member || !entry || !when || Number.isNaN(when.getTime())) return null;
    const detail = [entry.source, ...(homemade ? [home.meal ? t(`p4.meal.${home.meal}`) : null, ...home.parts.map((p) => `${p.name} ${p.qty}`.trim())] : [])];
    return { memberId: member.id, productLabel: entry.label, productRef: entry.ref, sourceLabel: detail.filter(Boolean).join(" · ").slice(0, 300), portion: entry.portion, records: entry.records, sample: false, day: date, eatenAt: when.toISOString() };
  }

  function review() {
    const problem = !member
      ? t("p4.pickMember")
      : !entry
        ? t(homemade ? "p4.nameFood" : "p4.pickFood")
        : !quantityOk
          ? t("p4.badQuantity")
          : !when || Number.isNaN(when.getTime())
            ? t("p4.badWhen")
            : inFuture(when)
              ? t("p4.futureWhen")
              : null;
    if (problem) {
      setNotice({ tone: "error", title: problem });
      window.scrollTo(0, 0);
      return;
    }
    setNotice(null);
    setConfirming(true);
  }

  async function confirm() {
    const next = input();
    if (!next || busy) return;
    setBusy(true);
    try {
      const duplicate = findDuplicate(next);
      if (!duplicate) await addToToday(next);
      setNotice({ tone: duplicate ? "warning" : "success", title: duplicate ? t("p4.alreadyLogged") : t("p4.logged", { food: next.productLabel, name: member!.name }) });
    } catch {
      setNotice({ tone: "error", title: t("fam.form.saveFailed") });
    } finally {
      setBusy(false);
      setConfirming(false);
      window.scrollTo(0, 0);
    }
  }

  return (
    <>
      <Header title={s("headerTitle")} sub={s("headerSub")} back={{ href: member ? `/family/member?id=${encodeURIComponent(member.id)}` : "/tracking", label: s("cancelBtn") }} />
      <Page>
        {notice && (
          <Banner tone={notice.tone} icon={notice.tone === "success" ? "check_circle" : "info"} title={notice.title} actions={notice.tone !== "error" ? <Link href="/tracking" className={SK.pillPrimary}>{s("viewTrackingLink")}</Link> : undefined} />
        )}

        <Section title={s("memberTitle")} sub={s("memberSub")}>
          {fam.ready && members.length === 0 ? (
            <Banner tone="warning" icon="group" title={t("fam.emptyTitle")} actions={<Link href="/family/add" className={SK.pillPrimary}>{t("stitch.familyLens.addMemberBtn")}</Link>} />
          ) : (
            <div className="grid grid-cols-2 gap-gutter-sm" role="radiogroup" aria-label={s("memberTitle")}>
              {members.map((m) => (
                <button key={m.id} type="button" role="radio" aria-checked={m.id === memberId} onClick={() => update({ checkingFor: m.id })} className={`flex items-center gap-gutter-sm rounded-full border p-gutter-xs font-label text-label-md text-on-surface ${m.id === memberId ? "bg-primary-container border-primary" : "bg-surface-container-lowest border-outline-variant"}`}>
                  <MemberAvatar m={m} size="sm" />
                  <span className="truncate">{m.name}</span>
                </button>
              ))}
            </div>
          )}
        </Section>

        <Section title={s("methodTitle")}>
          <div className="grid grid-cols-3 gap-1 bg-black/[0.04] rounded-full p-1" role="tablist">
            {(["scanned", "search", "homemade"] as const).map((m) => (
              <button key={m} type="button" role="tab" aria-selected={method === m} onClick={() => switchTo(m)} className={`min-h-11 px-gutter-xs rounded-full font-label text-label-sm text-center transition-colors duration-state-change ${method === m ? "bg-white shadow-sm text-on-surface" : "text-on-surface-variant"}`}>
                {s(m === "scanned" ? "tabScanned" : m === "search" ? "tabSearch" : "tabHomemade")}
              </button>
            ))}
          </div>
          {method === "scanned" && <ScannedPanel chosen={product} choose={choose} />}
          {method === "search" && <SearchPanel chosen={product} choose={choose} />}
          {homemade && <HomemadeForm value={home} onChange={setHome} unit={usedUnit as HomemadeUnit} />}
        </Section>

        <Section title={s("portionTitle")}>
          <div className={`${SK.card} grid grid-cols-2 gap-gutter-sm`}>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-on-surface-variant">{s("qtyLabel")}</span>
              <input inputMode="decimal" value={quantity} onChange={(e) => setQuantity(decimalInput(e.target.value))} aria-invalid={!quantityOk} className={`${field} font-headline text-title-md tabular-nums`} />
            </label>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-on-surface-variant">{s("unitLabel")}</span>
              <select value={usedUnit} onChange={(e) => setUnit(e.target.value as Unit)} className={field}>
                {units.map((u) => (
                  <option key={u} value={u}>{t(`p4.unit.${u}`)}</option>
                ))}
              </select>
            </label>
          </div>
        </Section>

        <Section title={s("previewTitle")} aside={entry && <span className="px-gutter-sm py-gutter-xs rounded-full bg-surface-container-low border border-outline-variant font-label text-label-sm text-on-surface-variant">{entry.source}</span>}>
          <article className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden shadow-sm" data-preview>
            <div className="px-gutter-md py-gutter-sm bg-surface-container-low border-b border-outline-variant flex items-center justify-between gap-gutter-sm">
              <span className="font-label text-label-md text-on-surface break-words">{entry?.label ?? t("p4.pickFood")}</span>
              <span className="font-label text-label-sm text-on-surface-variant tabular-nums shrink-0">{portionText}</span>
            </div>
            <dl className="divide-y divide-outline-variant">
              {PREVIEW.map((id) => {
                const v = amounts?.[id].value ?? null;
                return (
                  <div key={id} className="px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm">
                    <dt className="font-body text-body-md text-on-surface">{t(`nutrient.${id}`)}</dt>
                    <dd className={`font-label text-label-lg tabular-nums ${v === null ? "text-on-surface-variant" : "text-on-surface"}`}>{v === null ? t("p4.unavailable") : amountText(id, v)}</dd>
                  </div>
                );
              })}
            </dl>
          </article>
        </Section>

        <Section title={s("dtTitle")}>
          <div className={`${SK.card} grid grid-cols-2 gap-gutter-sm`}>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-on-surface-variant">{s("dateLabel")}</span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${field} text-body-sm`} />
            </label>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-on-surface-variant">{s("timeLabel")}</span>
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={`${field} text-body-sm`} />
            </label>
          </div>
        </Section>

        <div className="flex flex-col gap-gutter-sm">
          <button type="button" className={SK.primary} onClick={review} disabled={!fam.ready}>
            <Sym name="add_task" className="text-[20px]" />
            <span>{s("addBtn")}</span>
          </button>
          <button type="button" className={SK.secondary} onClick={() => router.back()}>{s("cancelBtn")}</button>
        </div>
      </Page>

      {confirming && entry && member && (
        <Sheet title={s("confirmTitle")} onClose={() => setConfirming(false)}>
          <p className="font-body text-body-sm text-on-surface-variant">{s("confirmSub")}</p>
          <dl className="my-gutter-md flex flex-col gap-gutter-sm">
            {[
              [s("cfMember"), member.name],
              [s("cfFood"), entry.label],
              [s("cfPortion"), portionText],
              [s("cfSource"), entry.source],
              [s("cfWhen"), `${date} ${time}`],
            ].map(([k, v]) => (
              <div key={k} className="flex items-start justify-between gap-gutter-md">
                <dt className="font-body text-body-sm text-on-surface-variant">{k}</dt>
                <dd className="font-label text-label-lg text-on-surface text-right break-words">{v}</dd>
              </div>
            ))}
          </dl>
          {amounts && Object.values(amounts).every((a) => a.value === null) && <p className="mb-gutter-md font-body text-body-sm text-on-surface-variant">{t("p4.noValuesWarning")}</p>}
          <div className="flex flex-col gap-gutter-sm">
            <button type="button" className={SK.primary} disabled={busy} onClick={() => void confirm()}>{s("cfConfirmBtn")}</button>
            <button type="button" className={SK.secondary} onClick={() => setConfirming(false)}>{s("cfReviewBtn")}</button>
          </div>
        </Sheet>
      )}
    </>
  );
}
