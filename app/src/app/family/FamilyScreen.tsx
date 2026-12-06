"use client";
// Screen 2 — Understand Your Family (doc 02 §3). Banner always on screen. Only consented profiles appear:
// in live mode the server decides (/api/calc excludes pending/withdrawn); in fixture mode the sample household applies the same rule.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/AppState";
import { ConcernLink } from "@/components/ConcernLink";
import { liveFamily, sampleFamily, type ProfileItem } from "@/components/family";
import { LensRowView } from "@/components/LensRowView";
import { ProfilesSheet } from "@/components/ProfilesSheet";
import { RahasyaConnect } from "@/components/RahasyaConnect";
import { TrustPanel } from "@/components/TrustPanel";
import { FamilyLensChart } from "@/components/FamilyLensChart";
import { IconChevron, IconMinus, IconPlus, IconUsers } from "@/components/icons";
import { Alert, Button, EmptyState, Header } from "@/components/ui";
import { api } from "@/lib/browser";
import { t } from "@/lib/i18n";
import { portionLabel } from "@/lib/labels";
import { familyLens, type LensMemberResult } from "@/nutrition/familyLens";
import { defaultPortion, portionKinds, stepPortion } from "@/nutrition/portion";
import type { Portion } from "@/types/nutrition";

const SAMPLE_PERSONAS = ["Appa", "Amma", "Ravi"];

export function FamilyScreen() {
  const router = useRouter();
  const { data, update, ready } = useApp();
  const sample = data.mode?.kind === "fixture";
  const scan = data.scan;
  // Products not persisted as a household scan (Open Food Facts / catalogue records) are calculated on this device
  // with illustrative, self-consented profiles — no database writes, nothing sent to AI.
  const local = sample || !(scan && /^[0-9a-f-]{36}$/i.test(scan.scanId));
  const [liveProfiles, setProfiles] = useState<ProfileItem[]>([]);
  const [members, setMembers] = useState<LensMemberResult[]>([]);
  const [sheet, setSheet] = useState(false);
  const [concern, setConcern] = useState(false);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);

  const live = useMemo(() => liveFamily(), []);
  const store = useMemo(() => (local ? sampleFamily(data, update) : live), [local, data, update, live]);

  // Seed the illustrative sample personas once (pending consent: each still agrees for themselves).
  useEffect(() => {
    if (ready && local && !data.sampleSeeded && data.sampleProfiles.length === 0)
      update({ sampleSeeded: true, sampleProfiles: SAMPLE_PERSONAS.map((n, i) => ({ id: `sample-${i + 1}-${n}`, displayName: n, consent: "pending", targets: [] })) });
  }, [ready, local, data.sampleSeeded, data.sampleProfiles.length, update]);

  // Sample mode reads profiles straight from state (always current); live mode fetches from the server.
  const profiles: ProfileItem[] = useMemo(
    () => (local ? data.sampleProfiles.map((p) => ({ ...p, isIllustrative: true })) : liveProfiles),
    [local, data.sampleProfiles, liveProfiles],
  );

  const refreshProfiles = useCallback(async () => {
    if (local) return;
    try {
      setProfiles(await store.list());
    } catch {
      setError(true);
    }
  }, [store, local]);

  useEffect(() => {
    if (!ready || !scan || local) return;
    let cancelled = false;
    store.list().then(
      (p) => !cancelled && setProfiles(p),
      () => !cancelled && setError(true),
    );
    return () => {
      cancelled = true;
    };
  }, [ready, scan, local, store]);

  const portionFor = useCallback(
    (id: string, i: number): Portion => data.portions[id] ?? (scan ? defaultPortion(scan.nutrients, i) : { kind: "servings", count: "1" }),
    [data.portions, scan],
  );

  // Recalculate whenever profiles or portions change.
  useEffect(() => {
    if (!scan) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        if (local) {
          const consented = profiles.filter((p) => p.consent === "granted");
          const res = familyLens(
            scan.nutrients,
            consented.map((p) => ({ profileId: p.id, displayName: p.displayName, isIllustrative: true, portion: portionFor(p.id, profiles.indexOf(p)), targets: p.targets })),
          );
          if (!cancelled) setMembers(res);
        } else {
          const res = await api<{ members: LensMemberResult[] }>("/api/calc", {
            method: "POST",
            body: JSON.stringify({ scanId: scan.scanId, portions: profiles.map((p, i) => ({ profileId: p.id, portion: portionFor(p.id, i) })) }),
          });
          if (!cancelled) setMembers(res.members);
        }
        if (!cancelled) setError(false);
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [scan, local, profiles, portionFor]);

  if (ready && !scan)
    return (
      <>
        <Header sample={sample} step={2} note={t("family.banner")} />
        <main className="page-in mx-auto w-full max-w-xl px-4 pb-[calc(var(--nav-h)+2rem)] pt-6">
          <h1 className="text-[1.75rem] font-extrabold leading-tight">{t("family.title")}</h1>
          <div className="mt-4">
            <EmptyState
              icon={<IconUsers size={28} />}
              title={t("family.emptyTitle")}
              body={t("family.emptyBody")}
              action={
                <Link href="/barcode" className="pressable inline-flex min-h-12 items-center justify-center rounded-xl bg-primary px-5 font-bold hover:bg-primary-ink">
                  {t("home.scanBarcode")}
                </Link>
              }
            />
          </div>
        </main>
      </>
    );
  if (!scan) return null;

  const kinds = portionKinds(scan.nutrients);
  const first = scan.nutrients.find((n) => n.declaredValue !== null) ?? scan.nutrients[0];

  function setPortion(id: string, p: Portion) {
    update((d) => ({ portions: { ...d.portions, [id]: p } }));
  }
  function changeKind(id: string, kind: Portion["kind"], unit?: "g" | "ml") {
    const p: Portion =
      kind === "servings" ? { kind, count: "1" } : kind === "quantity" ? { kind, value: "30", unit: unit ?? "g" } : kind === "pieces" ? { kind, count: "1" } : { kind, fraction: "1" };
    setPortion(id, p);
  }

  return (
    <>
      <Header sample={sample} step={2} note={t("family.banner")} />
      <main className="page-in mx-auto w-full max-w-xl px-4 pb-[calc(var(--nav-h)+7rem)] pt-5">
        <div className="flex items-end justify-between gap-3">
          <h1 className="text-3xl font-extrabold leading-tight sm:text-4xl">{t("family.title")}</h1>
          <Button variant="secondary" onClick={() => setSheet(true)} className="shrink-0">
            <IconUsers size={20} />
            {t("family.familyButton")}
          </Button>
        </div>

        {error && (
          <div className="mt-4">
            <Alert>{t("app.errorGeneric")}</Alert>
          </div>
        )}

        {!loading && members.length === 0 && (
          <button type="button" onClick={() => setSheet(true)} className="pressable rise mt-5 flex w-full items-center gap-4 rounded-2xl border border-dashed border-line-strong bg-surface p-5 text-left">
            <span className="grid size-14 shrink-0 place-items-center rounded-full border border-line bg-accent-wash">
              <IconUsers size={26} />
            </span>
            <span>
              <span className="block text-lg font-extrabold">{t("family.noProfiles")}</span>
              <span className="text-[15px] text-ink-2">{t("profiles.selfAttested")}</span>
            </span>
          </button>
        )}
        {loading && members.length === 0 && <div className="skeleton mt-5 h-40 rounded-2xl" aria-label={t("app.loading")} />}

        {members.length > 0 && <FamilyLensChart members={members} />}

        <ul className="mt-5 space-y-4">
          {members.map((m, idx) => {
            const portion = m.portion;
            return (
              <li key={m.profileId} className="rise overflow-hidden rounded-2xl border border-line bg-surface" style={{ animationDelay: `${idx * 60}ms` }}>
                <div className="flex items-center justify-between gap-3 border-b border-line bg-muted px-4 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-primary font-[family-name:var(--font-display)] text-lg font-extrabold">
                      {m.displayName.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <h2 className="truncate text-xl font-extrabold">{m.displayName}</h2>
                      {m.isIllustrative && <span className="text-[13px] text-ink-3">{t("profiles.illustrative")}</span>}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
                  <span className="text-[13px] font-bold uppercase tracking-[0.06em] text-ink-3">{t("family.portion")}</span>
                  <div className="flex items-center rounded-full border border-line bg-bg">
                    <button type="button" aria-label="−" onClick={() => setPortion(m.profileId, stepPortion(portion, -1))} className="pressable grid size-11 place-items-center rounded-full">
                      <IconMinus size={20} />
                    </button>
                    <span className="num min-w-28 text-center text-lg font-extrabold" aria-live="polite">
                      {portionLabel(portion)}
                    </span>
                    <button type="button" aria-label="+" onClick={() => setPortion(m.profileId, stepPortion(portion, 1))} className="pressable grid size-11 place-items-center rounded-full">
                      <IconPlus size={20} />
                    </button>
                  </div>
                  {kinds.length > 1 && (
                    <select
                      aria-label={t("family.portion")}
                      className="min-h-11 rounded-full border border-line bg-surface px-3 font-bold"
                      value={portion.kind === "quantity" ? `quantity:${portion.unit}` : portion.kind}
                      onChange={(e) => {
                        const [k, u] = e.target.value.split(":");
                        changeKind(m.profileId, k as Portion["kind"], u as "g" | "ml" | undefined);
                      }}
                    >
                      {kinds.map((k) => (
                        <option key={`${k.kind}${k.unit ?? ""}`} value={k.kind === "quantity" ? `quantity:${k.unit}` : k.kind}>
                          {k.kind === "quantity" ? k.unit : k.kind === "pack" ? t("family.wholePack") : t(`family.${k.kind}`)}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <ul className="px-4 pb-2 pt-1">
                  {m.rows.map((row) => (
                    <LensRowView key={row.nutrientId} row={row} portion={portion} servingQty={first?.servingQty ?? null} servingUnit={first?.servingUnit ?? null} />
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>

        <TrustPanel product={scan.product} nutrients={scan.nutrients} sample={sample} capturedAt={first?.capturedAt ?? null} />

        <ConcernLink onOpenPanel={() => setConcern(true)} />
      </main>
      <div className="fixed inset-x-0 bottom-[var(--nav-h)] z-30 border-t border-line bg-bg/95 px-4 py-3 backdrop-blur-md">
        <div className="mx-auto max-w-xl">
          <Button className="w-full text-lg" onClick={() => router.push("/choose")}>
            {t("family.continue")}
            <IconChevron size={20} />
          </Button>
        </div>
      </div>
      {sheet && <ProfilesSheet store={store} profiles={profiles} onChanged={refreshProfiles} onClose={() => setSheet(false)} />}
      {concern && <RahasyaConnect scan={scan} onClose={() => setConcern(false)} onPreference={() => router.push("/choose")} />}
    </>
  );
}
