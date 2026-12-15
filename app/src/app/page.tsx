"use client";
// Home Dashboard — markup ported from the approved Stitch screen (home_dashboard/code.html), bound to real data:
// family store (members, today's logged portions), recents (product checks) and the current product (insight card).
// Scanning never logs; "Today's nutrition" is from logged portions only. Missing values are never shown as 0.
import Link from "next/link";
import { useEffect, useState } from "react";
import { t } from "@/lib/i18n";
import { Page, Sheet, Sym, Toast } from "@/components/ui";
import { SK } from "@/components/stitchKit";
import { FamilyPill, HouseholdHeader, householdTitle, MemberAvatar } from "@/components/FamilyParts";
import { amountText as amount, focusOf } from "@/family/focus";
import { useApp } from "@/components/AppState";
import { addToToday, liveMembers, useFamily } from "@/family/store";
import { localDay, type LogEntry, type Member, type TrackedNutrient } from "@/family/model";
import { dayTotals, type DayTotal } from "@/family/totals";
import { familyStatus, type FamilyStatus } from "@/nutrition/familyStatus";
import { resolveReference } from "@/nutrition/references";
import { keyOf, useRecents, type RecentEntry } from "@/lib/recents";
import { displayName, quickRows } from "@/lib/productView";
import { defaultPortion } from "@/nutrition/portion";
import { portionLabel, sourceLabel } from "@/lib/labels";

const s = (k: string, v?: Record<string, string | number>) => t(`stitch.homeDashboard.${k}`, v);

const RING_STROKE: Record<FamilyStatus, string> = {
  ok: "stroke-primary",
  reached: "stroke-primary",
  progress: "stroke-primary",
  caution: "stroke-muted-amber",
  over: "stroke-error",
  neutral: "stroke-outline-variant",
  incomplete: "stroke-outline-variant",
  no_reference: "stroke-outline-variant",
  none_logged: "stroke-outline-variant",
};

/** Thin progress ring around a member avatar: today's progress against their own reference, coloured by status. */
function AvatarRing({ status, fill, children }: { status: FamilyStatus; fill: number; children: React.ReactNode }) {
  const r = 24;
  const c = 2 * Math.PI * r;
  const pct = Math.min(1, Math.max(0, fill));
  return (
    <div className="relative grid h-[52px] w-[52px] shrink-0 place-items-center">
      <svg viewBox="0 0 52 52" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="26" cy="26" r={r} fill="none" strokeWidth="2" className="stroke-black/[0.06]" />
        <circle cx="26" cy="26" r={r} fill="none" strokeWidth="2" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} className={`ring-arc ${RING_STROKE[status]}`} />
      </svg>
      {children}
    </div>
  );
}

/** One-tap re-log of foods this member has already logged (same portion), newest first. */
function KitchenStaples({ member, entries }: { member: Member; entries: LogEntry[] }) {
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const seen = new Set<string>();
  const staples = entries
    .filter((e) => !e.deletedAt && e.memberId === member.id)
    .sort((a, b) => (b.eatenAt ?? "").localeCompare(a.eatenAt ?? ""))
    .filter((e) => (seen.has(e.productRef) ? false : (seen.add(e.productRef), true)))
    .slice(0, 6);
  if (staples.length === 0) return null;
  const log = async (e: LogEntry) => {
    setBusy(e.id);
    try {
      await addToToday({ memberId: member.id, productLabel: e.productLabel, productRef: e.productRef, sourceLabel: e.sourceLabel, portion: e.portion, records: e.records, sample: e.sample });
      setToast(t("stitchx.staplesLogged", { item: e.productLabel, name: member.name }));
    } catch {
      setToast(t("stitchx.staplesError"));
    } finally {
      setBusy(null);
    }
  };
  return (
    <section aria-label={t("stitchx.kitchenStaples")} className="flex flex-col gap-gutter-sm">
      <h3 className="font-label text-label-md text-on-surface-variant">{t("stitchx.kitchenStaples")}</h3>
      <div className="-mx-gutter-xs flex gap-gutter-sm overflow-x-auto px-gutter-xs pb-gutter-xs">
        {staples.map((e) => (
          <button
            key={e.id}
            type="button"
            disabled={busy === e.id}
            onClick={() => void log(e)}
            className="inline-flex min-h-11 shrink-0 items-center gap-gutter-xs rounded-full border border-black/[0.08] bg-white px-gutter-md font-label text-label-md text-on-surface transition-all duration-150 ease-out active:scale-[0.97] disabled:opacity-60"
          >
            <Sym name="add" className="text-[16px] text-primary" />
            <span className="max-w-[160px] truncate">{e.productLabel}</span>
          </button>
        ))}
      </div>
      <Toast message={toast} onDone={() => setToast(null)} />
    </section>
  );
}

function MemberCard({ m, entries, selected, onSelect }: { m: Member; entries: LogEntry[]; selected: boolean; onSelect: () => void }) {
  const id = focusOf(m);
  const total = dayTotals(entries, m.id, localDay())[id];
  const ref = resolveReference(m, id);
  const st = familyStatus(total, ref);
  const none = total.entries === 0;
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={`member-card h-full w-full text-left bg-surface-container-lowest border ${selected ? "border-primary shadow-sm" : "border-outline-variant hover:border-sage-green"} rounded-lg p-gutter-md active:scale-[0.98] transition-colors duration-state-change flex flex-col justify-between gap-gutter-md`}
    >
      <div className="flex items-center gap-gutter-sm">
        <AvatarRing status={st.status} fill={st.fill}>
          <MemberAvatar m={m} />
        </AvatarRing>
        <div className="min-w-0">
          <h3 className="font-headline text-title-md text-on-surface">{m.name}</h3>
          <p className="font-body text-body-sm text-on-surface-variant">{m.healthNotes.length ? t(`fam.note.${m.healthNotes[0]}`) : t(`nutrient.${id}`)}</p>
        </div>
      </div>
      <div className="flex flex-col gap-gutter-xs">
        {none ? (
          <p className="font-body text-body-sm text-on-surface-variant">{s("progKamala")}</p>
        ) : (
          <p className="font-body text-body-sm text-on-surface tabular-nums">
            {total.value === null
              ? t(`fam.status.incomplete`, { n: total.missing })
              : ref
                ? id === "sodium"
                  ? t("stitchx.progressMg", { v: amount(id, total.value).replace(" mg", ""), ref: amount(id, ref.value).replace(" mg", "") }) // Stitch: "1,420 / 2,000 mg"
                  : t("stitchx.progress", { v: amount(id, total.value), ref: amount(id, ref.value) })
                : t("stitchx.noRef", { v: amount(id, total.value) })}
          </p>
        )}
        <FamilyPill status={st.status} n={total.missing} className="self-start" />
      </div>
    </button>
  );
}

const ROWS: { id: TrackedNutrient; key: string; bar: string }[] = [
  { id: "total_sugars", key: "nutSugar", bar: "bg-primary" },
  { id: "sodium", key: "nutSodium", bar: "bg-sage-green" },
  { id: "protein", key: "nutProtein", bar: "bg-primary" },
  { id: "saturated_fat", key: "nutSatFat", bar: "bg-muted-amber" },
  { id: "fibre", key: "nutFibre", bar: "bg-primary" },
];

function NutritionRow({ m, id, label, bar, total }: { m: Member; id: TrackedNutrient; label: string; bar: string; total: DayTotal }) {
  const ref = resolveReference(m, id);
  const st = familyStatus(total, ref);
  const pct = Math.round(st.fill * 100);
  const value = total.value === null ? t("fam.status.incomplete", { n: total.missing }) : ref ? `${amount(id, total.value)} / ${amount(id, ref.value)}` : amount(id, total.value);
  return (
    <div className="flex flex-col gap-gutter-xs">
      <div className="flex items-center justify-between">
        <span className="font-label text-label-lg text-on-surface">{label}</span>
        <span className="font-label text-label-lg text-on-surface tabular-nums">{value}</span>
      </div>
      <div className="w-full h-2.5 rounded-full bg-surface-container-low overflow-hidden" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full ${bar} transition-all duration-surface-enter`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

const CHIP = "inline-flex items-center gap-gutter-xs min-h-11 px-gutter-md rounded-full bg-surface-container-lowest border border-outline-variant font-label text-label-md text-primary hover:border-primary transition-colors duration-state-change";

/** Every feature as an icon, so nothing hides behind menus. Rahasya Connect needs a product: without one it asks for it. */
const FEATURES: { icon: string; key: string; href: string }[] = [
  { icon: "document_scanner", key: "scan", href: "/scan" },
  { icon: "barcode_scanner", key: "barcode", href: "/barcode" },
  { icon: "search", key: "search", href: "/search" },
  { icon: "compare_arrows", key: "compare", href: "/compare" },
  { icon: "restaurant", key: "log", href: "/log" },
  { icon: "monitoring", key: "tracking", href: "/tracking" },
  { icon: "receipt_long", key: "retail", href: "/retail" },
];

function Features({ connectHref }: { connectHref: string | null }) {
  const [asking, setAsking] = useState(false);
  const tile = "flex flex-col items-center gap-gutter-xs rounded-lg p-gutter-xs text-center hover:bg-surface-container-low active:scale-[0.97] transition-colors duration-state-change";
  const icon = (name: string) => (
    <span className="w-12 h-12 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center">
      <Sym name={name} className="text-[24px]" />
    </span>
  );
  const label = (key: string) => <span className="font-label text-label-sm text-on-surface leading-tight">{t(`p5.f.${key}`)}</span>;
  return (
    <section aria-labelledby="features-heading" className="flex flex-col gap-gutter-md">
      <h2 id="features-heading" className="font-headline text-headline-md text-on-surface">{t("p5.featTitle")}</h2>
      <div className="grid grid-cols-4 gap-y-gutter-md gap-x-gutter-xs">
        {FEATURES.map((f) => (
          <Link key={f.key} href={f.href} className={tile}>
            {icon(f.icon)}
            {label(f.key)}
          </Link>
        ))}
        {connectHref ? (
          <Link href={connectHref} className={tile}>
            {icon("flag")}
            {label("connect")}
          </Link>
        ) : (
          <button type="button" onClick={() => setAsking(true)} className={tile}>
            {icon("flag")}
            {label("connect")}
          </button>
        )}
      </div>
      {asking && (
        <Sheet title={t("p5.connectPick")} onClose={() => setAsking(false)}>
          <p className="mb-gutter-md font-body text-body-md text-on-surface-variant">{t("p5.connectPickBody")}</p>
          <div className="flex flex-col gap-gutter-sm">
            {FEATURES.slice(0, 3).map((f) => (
              <Link key={f.key} href={f.href} className={SK.secondary}>
                <Sym name={f.icon} className="text-[20px]" />
                <span>{t(`p5.f.${f.key}`)}</span>
              </Link>
            ))}
          </div>
        </Sheet>
      )}
    </section>
  );
}

function when(iso: string): string {
  const d = new Date(iso);
  const day = localDay(d);
  const y = new Date();
  y.setDate(y.getDate() - 1);
  const word = day === localDay() ? t("stitchx.today") : day === localDay(y) ? t("stitchx.yesterday") : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return `${word}, ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
}

function RecentCard({ r, logged }: { r: RecentEntry; logged: boolean }) {
  return (
    <Link
      href={`/product?open=${encodeURIComponent(keyOf(r))}`}
      className="bg-surface-container-lowest border border-outline-variant rounded-lg p-gutter-md hover:border-sage-green active:scale-[0.99] transition-colors duration-state-change flex items-start gap-gutter-md"
    >
      <div className="w-16 h-16 rounded-md bg-surface-container-low flex items-center justify-center shrink-0 overflow-hidden">
        <Sym name="inventory_2" className="text-on-surface-variant text-[28px]" />
      </div>
      <div className="flex-1 min-w-0 flex flex-col gap-gutter-xs">
        <div className="flex items-center justify-between gap-gutter-sm">
          <h3 className="font-headline text-title-md text-on-surface">{r.label}</h3>
          <Sym name="chevron_right" className="text-on-surface-variant text-[18px] shrink-0" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
          <span className="font-body text-body-sm text-on-surface-variant tabular-nums">
            {when(r.at)} · {logged ? t("stitchx.logged") : t("stitchx.scannedOnly")}
          </span>
          {r.checkedAt && (
            <span role="status" className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-success-container text-on-success-container font-label text-label-sm shrink-0">
              <Sym name="verified" className="text-[14px]" />
              <span>{s("statusConfirmed")}</span>
            </span>
          )}
        </div>
        <p className="font-body text-body-sm text-on-surface-variant">
          {t(`stitchx.${SOURCE_WORD[r.kind](r)}`)} · {logged ? t("stitchx.logged") : t("stitchx.notLogged")}
        </p>
      </div>
    </Link>
  );
}

/** Where a recent check's values came from, in Stitch's third card line. Only what the device actually recorded. */
const SOURCE_WORD: Record<RecentEntry["kind"], (r: RecentEntry) => string> = {
  scan: (r) => (r.checkedAt ? "srcLabel" : "srcPhoto"),
  barcode: () => "srcBarcode",
  catalogue: () => "srcCatalogue",
  local: () => "srcManual",
  sample: () => "srcSample",
};

export default function Home() {
  const fam = useFamily();
  const members = liveMembers(fam);
  const recents = useRecents();
  const { data, update } = useApp();
  const [picked, setPicked] = useState<string | null>(null);
  // Home means the user left any compare pick behind: a later scan must open the product, not fill a slot.
  const picking = !!data.pickingSlot;
  useEffect(() => {
    if (picking) update({ pickingSlot: null });
  }, [picking, update]);
  // Next prerenders this page without a clock: "today" exists only once the on-device store has loaded.
  const today = fam.ready ? localDay() : "";
  const todays = fam.entries.filter((e) => !e.deletedAt && e.day === today);
  const viewing = members.find((m) => m.id === picked) ?? members[0] ?? null;
  const totals = viewing ? dayTotals(fam.entries, viewing.id, today) : null;

  const scan = data.scan;
  const portion = scan ? (data.portions.quick ?? defaultPortion(scan.nutrients)) : null; // "quick": Calculate Portion's choice
  const rows = scan && portion ? quickRows(scan.nutrients, portion) : [];
  const inPortion = (id: string) => {
    const r = rows.find((x) => x.nutrientId === id);
    return r && r.kind === "calculated" ? r.display : "—";
  };

  return (
    <>
      <HouseholdHeader title={fam.ready ? householdTitle(members) : t("app.name")} />

      <Page>
        <section aria-labelledby="overview-heading" className="flex flex-col gap-gutter-md">
          <article className="bg-surface-container-lowest border border-outline-variant rounded-xl p-gutter-lg shadow-sm flex flex-col gap-gutter-lg">
            <header className="flex items-start justify-between gap-gutter-sm">
              <div>
                <h2 id="overview-heading" className="font-headline text-headline-md text-on-surface">{s("overviewTitle")}</h2>
                <p className="font-body text-body-sm text-on-surface-variant">{s("overviewSub")}</p>
              </div>
              <span className="font-label text-label-sm text-on-surface-variant bg-surface-container-low px-gutter-sm py-gutter-xs rounded-full shrink-0">{s("overviewDate")}</span>
            </header>
            <div className="grid grid-cols-3 gap-gutter-sm">
              {(
                [
                  [members.length, "statProfiles", "/family"],
                  [recents.length, "statChecked", "/saved"],
                  [todays.length, "statLogged", "/tracking"],
                ] as const
              ).map(([n, k, href]) => (
                <Link key={k} href={href} className="bg-surface-container-low rounded-md p-gutter-md flex flex-col gap-gutter-xs hover:bg-surface-container active:scale-[0.98] transition-colors duration-state-change">
                  <span className="font-display text-headline-md text-on-surface tabular-nums">{n}</span>
                  <span className="font-body text-body-sm text-on-surface-variant">{s(k)}</span>
                </Link>
              ))}
            </div>
            <p className="font-body text-body-sm text-on-surface-variant flex items-center gap-gutter-xs">
              <Sym name="info" className="text-[16px] text-primary shrink-0" />
              <span>{s("scanVsLogNote")}</span>
            </p>
            <Link
              href="/scan"
              className={SK.primary}
            >
              <Sym name="qr_code_scanner" className="text-[20px]" />
              <span>{s("scanCta")}</span>
            </Link>
            {viewing && <KitchenStaples key={viewing.id} member={viewing} entries={fam.entries} />}
          </article>
        </section>

        <Features connectHref={scan && data.mode?.kind !== "fixture" ? "/product?connect=1" : null} />

        {scan && portion && (
          <section aria-labelledby="insight-heading">
            <article className="bg-primary-container border border-sage-green rounded-xl p-gutter-lg flex flex-col gap-gutter-md">
              <header className="flex items-center justify-between gap-gutter-sm">
                <div className="flex items-center gap-gutter-sm">
                  <Sym name="auto_awesome" className="text-on-primary-container text-[20px]" />
                  <h2 id="insight-heading" className="font-headline text-title-md text-on-primary-container">{s("insightTitle")}</h2>
                </div>
                <span className="font-label text-label-sm text-on-primary-container bg-surface-container-lowest px-gutter-sm py-gutter-xs rounded-full">
                  {portion.kind === "servings" && portion.count === "1" && scan.product.servingQty && scan.product.servingUnit
                    ? t("stitchx.servingBadge", { qty: scan.product.servingQty, unit: scan.product.servingUnit })
                    : portionLabel(portion, scan.product.servingUnit)}
                </span>
              </header>
              <div className="flex flex-col gap-gutter-sm">
                <p className="font-headline text-title-md text-on-primary-container">{displayName(scan.product.brand, scan.product.name)}</p>
                <div className="grid grid-cols-2 gap-gutter-sm">
                  {(
                    [
                      ["insightSugarLabel", "total_sugars"],
                      ["insightProteinLabel", "protein"],
                    ] as const
                  ).map(([k, id]) => (
                    <div key={k} className="bg-surface-container-lowest rounded-md px-gutter-md py-gutter-sm flex flex-col gap-gutter-xs">
                      <span className="font-body text-body-sm text-on-surface-variant">{s(k)}</span>
                      <span className="font-headline text-title-md text-on-surface tabular-nums">{inPortion(id)}</span>
                    </div>
                  ))}
                </div>
                <p className="font-body text-body-sm text-on-primary-container">{s("insightBody")}</p>
              </div>
              <footer className="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-sage-green">
                <span className="font-body text-body-sm text-on-primary-container">{scan.nutrients[0]?.source === "package_photo" && scan.nutrients.every((n) => n.extractionState === "user_confirmed" || n.extractionState === "corrected_by_user")
                    ? s("insightSource")
                    : scan.nutrients[0]
                      ? sourceLabel(scan.nutrients[0].source)
                      : ""}</span>
                <Link
                  href="/product"
                  className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-primary text-on-primary font-label text-label-md hover:opacity-90 active:scale-[0.98] transition-colors duration-state-change"
                >
                  <Sym name="calculate" className="text-[16px]" />
                  <span>{s("calculatePortion")}</span>
                </Link>
              </footer>
            </article>
          </section>
        )}

        <section aria-labelledby="family-heading" className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-sm">
            <div>
              <h2 id="family-heading" className="font-headline text-headline-md text-on-surface">{s("familyHeading")}</h2>
              <p className="font-body text-body-sm text-on-surface-variant">{s("familySub")}</p>
            </div>
            <Link href="/family" className="font-label text-label-md text-primary hover:underline shrink-0">{s("viewAll")}</Link>
          </div>
          {fam.ready && members.length === 0 && (
            <div className={`${SK.card} flex flex-col gap-gutter-sm`}>
              <p className="font-headline text-title-md text-on-surface">{t("fam.emptyTitle")}</p>
              <p className="font-body text-body-sm text-on-surface-variant">{t("fam.emptyBody")}</p>
              <Link href="/family/add" className={SK.primary}>{t("profiles.add")}</Link>
            </div>
          )}
          {members.length > 0 && (
            <div className="grid grid-cols-2 gap-gutter-md items-stretch">
              {members.slice(0, 4).map((m) => (
                <MemberCard key={m.id} m={m} entries={fam.entries} selected={m.id === viewing?.id} onSelect={() => setPicked(m.id)} />
              ))}
            </div>
          )}
        </section>

        {viewing && totals && (
          <section aria-labelledby="nutrition-heading" className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-gutter-sm">
              <div>
                <h2 id="nutrition-heading" className="font-headline text-headline-md text-on-surface">{s("nutritionHeading")}</h2>
                <p className="font-body text-body-sm text-on-surface-variant">{s("nutritionSub")}</p>
              </div>
              <span className="font-label text-label-md text-on-primary-container bg-primary-container px-gutter-md py-gutter-xs rounded-full shrink-0">{t("stitchx.viewing", { name: viewing.name })}</span>
            </div>
            <div className="flex flex-wrap gap-gutter-sm">
              <Link href={`/family/member?id=${encodeURIComponent(viewing.id)}`} className={CHIP}>
                <Sym name="person" className="text-[16px]" />
                <span>{t("p5.openProfile", { name: viewing.name })}</span>
              </Link>
              <Link href={`/tracking?member=${encodeURIComponent(viewing.id)}`} className={CHIP}>
                <Sym name="monitoring" className="text-[16px]" />
                <span>{t("p5.seeTracking")}</span>
              </Link>
            </div>
            <article className="bg-surface-container-lowest border border-outline-variant rounded-xl p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
              {totals.sodium.entries > 0 ? (
                <div className="flex flex-col gap-gutter-md">
                  {ROWS.map((r) => (
                    <NutritionRow key={r.id} m={viewing} id={r.id} label={s(r.key)} bar={r.bar} total={totals[r.id]} />
                  ))}
                </div>
              ) : (
                <div className="py-gutter-md flex flex-col items-center text-center gap-gutter-sm">
                  <div className="w-12 h-12 rounded-full bg-surface-container-low flex items-center justify-center text-on-surface-variant">
                    <Sym name="restaurant" className="text-[24px]" />
                  </div>
                  <h3 className="font-headline text-title-md text-on-surface">{s("emptyTitle")}</h3>
                  <p className="font-body text-body-sm text-on-surface-variant max-w-xs">{s("emptyBody")}</p>
                  <Link
                    href="/log"
                    className="mt-gutter-xs inline-flex items-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded-full bg-primary-container text-on-primary-container font-label text-label-md hover:bg-sage-green transition-colors duration-state-change"
                  >
                    <Sym name="add" className="text-[16px]" />
                    <span>{s("logPortionBtn")}</span>
                  </Link>
                </div>
              )}
            </article>
          </section>
        )}

        {recents.length > 0 && (
          <section aria-labelledby="recent-heading" className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-gutter-sm">
              <div>
                <h2 id="recent-heading" className="font-headline text-headline-md text-on-surface">{s("recentHeading")}</h2>
                <p className="font-body text-body-sm text-on-surface-variant">{s("recentSub")}</p>
              </div>
              <Link href="/saved" className="font-label text-label-md text-primary hover:underline shrink-0">{s("seeAll")}</Link>
            </div>
            <div className="flex flex-col gap-gutter-md">
              {recents.slice(0, 3).map((r) => (
                <RecentCard key={keyOf(r)} r={r} logged={fam.entries.some((e) => !e.deletedAt && e.day === localDay(new Date(r.at)) && e.productRef.endsWith(r.ref))} />
              ))}
            </div>
          </section>
        )}
      </Page>
    </>
  );
}
