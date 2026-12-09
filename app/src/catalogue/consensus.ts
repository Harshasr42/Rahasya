// Community consensus for the shared catalogue (Phase A3). Pure and unit-tested; the server only loads the pool and
// writes the result. Rules:
// - Eligible: one contribution per contributor (their latest), from an account at least 3 days old, not blocked, not
//   rejected, with the same FULL identity key (barcode, pack, variant, market, preparation). Callers load the pool by
//   key; anything with another key is ignored here too.
// - Per nutrient, values are compared pairwise with the existing compareNutrient() and TOLERANCES, only within the same
//   unit and per-100 basis.
// - A nutrient is published only when ≥ 3 eligible values agree pairwise (VERIFIED) AND ≥ 2 of them are the identical
//   printed value (decimal-normalised). The published value is that exact printed value: never an average, median or
//   rounded number. Close-but-not-identical values publish nothing until a later entry repeats one exactly, or an
//   admin picks one of the submitted values.
// - Any USER_VERIFICATION_REQUIRED pair marks both contributions "conflict"; every contribution is kept.
// - A version is created only when every essential nutrient present in the pool has a published value and the result
//   differs from the latest version. Older versions are never changed (the database enforces it as well).
// - value_sources holds per-field counts and the basis only: no contribution or contributor ids.
import Decimal from "decimal.js";
import { compareNutrient } from "@/nutrition/labelVerify";
import { ESSENTIALS } from "@/nutrition/essentials";
import type { NutrientId, NutrientRecord } from "@/types/nutrition";

export const MIN_ACCOUNT_AGE_MS = 3 * 86_400_000;
export const MIN_AGREEING = 3;
export const MIN_IDENTICAL = 2;

export type Market = "INDIA" | "OTHER" | "UNKNOWN";
export type Preparation = "as_sold" | "prepared";
export interface IdentityKey {
  /** 14-digit canonical GTIN. */
  barcode: string;
  packQty: string;
  packUnit: "g" | "ml";
  variantKey: string;
  market: Market;
  preparation: Preparation;
}
export const keyString = (k: IdentityKey) => [k.barcode, new Decimal(k.packQty).toString(), k.packUnit, k.variantKey, k.market, k.preparation].join("|");

export interface ContribNutrient {
  nutrientId: NutrientId;
  /** As printed (decimal string). */
  value: string;
  unit: "g" | "mg" | "mcg" | "kcal" | "kJ";
  basis: "per_100g" | "per_100ml";
}
export type ContributionStatus = "unconfirmed" | "conflict" | "agreed" | "rejected";
export interface PoolEntry {
  id: string;
  contributorId: string;
  createdAt: string;
  /** When the contributor's ACCOUNT was created (auth), not their first contribution. */
  accountCreatedAt: string;
  blocked: boolean;
  status: ContributionStatus;
  key: IdentityKey;
  name: string;
  brand: string | null;
  variant: string | null;
  categoryTags: string[];
  nutrients: ContribNutrient[];
}
export type VersionNutrient = ContribNutrient;
export type FieldBasis = "community_agreement" | "admin";
export interface NewVersion {
  basis: FieldBasis;
  name: string;
  brand: string | null;
  variant: string | null;
  /** Kept only when every supporting entry gives the same set; otherwise empty (category unknown → not comparable). */
  categoryTags: string[];
  nutrients: VersionNutrient[];
  /** Counts and basis only. */
  valueSources: Record<string, { basis: FieldBasis; agreeing: number }>;
  /** Service-role-only link table rows (version_evidence). */
  evidence: { nutrientId: NutrientId; contributionId: string }[];
}
export type NutrientState = "published" | "close_not_identical" | "conflict" | "insufficient";
export interface ConsensusResult {
  eligible: string[];
  nutrientStates: Partial<Record<NutrientId, NutrientState>>;
  /** Only changes; a rejected contribution is never touched. */
  statusUpdates: { id: string; status: ContributionStatus }[];
  version: NewVersion | null;
}

const norm = (v: string) => new Decimal(v).toString();
const asRecord = (n: ContribNutrient): NutrientRecord => ({
  nutrientId: n.nutrientId,
  printedName: n.nutrientId,
  declaredValue: n.value,
  declaredUnit: n.unit,
  basis: n.basis,
  servingQty: null,
  servingUnit: null,
  netQty: null,
  netUnit: null,
  piecesPerServing: null,
  pieceWeight: null,
  normalised: null,
  source: "user_entry",
  extractionState: "user_confirmed",
  evidenceStatus: "user_confirmed_against_package",
  unavailableReason: null,
  productId: "community",
  variantId: "community",
  capturedAt: "1970-01-01T00:00:00Z",
});

export function eligiblePool(pool: PoolEntry[], key: IdentityKey, now: number): PoolEntry[] {
  const k = keyString(key);
  const latest = new Map<string, PoolEntry>();
  for (const e of pool) {
    if (keyString(e.key) !== k || e.blocked || e.status === "rejected") continue;
    if (now - new Date(e.accountCreatedAt).getTime() < MIN_ACCOUNT_AGE_MS) continue;
    const prev = latest.get(e.contributorId);
    if (!prev || e.createdAt > prev.createdAt || (e.createdAt === prev.createdAt && e.id > prev.id)) latest.set(e.contributorId, e);
  }
  return [...latest.values()].sort((a, b) => a.id.localeCompare(b.id));
}

type Val = { cid: string; n: ContribNutrient; rec: NutrientRecord; printed: string };
const agree = (a: Val, b: Val) => compareNutrient(a.n.nutrientId, a.rec, b.rec).status === "VERIFIED";
const clash = (a: Val, b: Val) => compareNutrient(a.n.nutrientId, a.rec, b.rec).status === "USER_VERIFICATION_REQUIRED";

/** The best pairwise-agreeing set containing ≥ 2 identical printed values, or null. Deterministic. */
function publishable(vals: Val[]): { value: Val; set: Val[] } | null {
  const byPrinted = new Map<string, Val[]>();
  for (const v of vals) byPrinted.set(v.printed, [...(byPrinted.get(v.printed) ?? []), v]);
  let best: { value: Val; set: Val[]; same: number } | null = null;
  for (const [printed, copies] of [...byPrinted.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (copies.length < MIN_IDENTICAL) continue;
    const set = [...copies];
    if (!set.every((x, i) => set.every((y, j) => i === j || agree(x, y)))) continue;
    for (const v of vals) if (v.printed !== printed && set.every((s) => agree(s, v))) set.push(v);
    if (set.length < MIN_AGREEING) continue;
    if (!best || set.length > best.set.length || (set.length === best.set.length && copies.length > best.same)) best = { value: copies[0], set, same: copies.length };
  }
  return best && { value: best.value, set: best.set };
}

const closeTriple = (vals: Val[]) => vals.some((a, i) => vals.some((b, j) => j > i && agree(a, b) && vals.some((c, k) => k > j && agree(a, c) && agree(b, c))));

const sameNutrients = (a: VersionNutrient[], b: VersionNutrient[]) => {
  const s = (x: VersionNutrient[]) => x.map((n) => `${n.nutrientId}|${norm(n.value)}|${n.unit}|${n.basis}`).sort().join(";");
  return s(a) === s(b);
};

/**
 * @param latest the newest published version for this key (null when none)
 * @param adminPicks nutrient → one of the SUBMITTED printed values, chosen by an admin for a close-but-not-identical case
 */
export function evaluateConsensus(pool: PoolEntry[], key: IdentityKey, now: number, latest: { nutrients: VersionNutrient[] } | null, adminPicks: Partial<Record<NutrientId, string>> = {}): ConsensusResult {
  const eligible = eligiblePool(pool, key, now);
  const nutrientStates: ConsensusResult["nutrientStates"] = {};
  const conflicted = new Set<string>();
  const agreedSets = new Map<NutrientId, Val[]>();
  const published: VersionNutrient[] = [];
  const valueSources: NewVersion["valueSources"] = {};
  const ids = [...new Set(eligible.flatMap((e) => e.nutrients.map((n) => n.nutrientId)))].sort();
  let usedAdmin = false;

  for (const id of ids) {
    const all: Val[] = eligible.flatMap((e) => e.nutrients.filter((n) => n.nutrientId === id).slice(0, 1).map((n) => ({ cid: e.id, n, rec: asRecord(n), printed: norm(n.value) })));
    // Only the same unit and per-100 basis are ever compared.
    const groups = new Map<string, Val[]>();
    for (const v of all) groups.set(`${v.n.unit}|${v.n.basis}`, [...(groups.get(`${v.n.unit}|${v.n.basis}`) ?? []), v]);
    let state: NutrientState = "insufficient";
    let hit: { value: Val; set: Val[] } | null = null;
    for (const vals of groups.values()) {
      for (const [i, a] of vals.entries())
        for (const b of vals.slice(i + 1))
          if (clash(a, b)) {
            conflicted.add(a.cid);
            conflicted.add(b.cid);
          }
      const p = publishable(vals);
      if (p && (!hit || p.set.length > hit.set.length)) hit = p;
    }
    const pick = adminPicks[id];
    if (hit) {
      state = "published";
      published.push({ ...hit.value.n, value: hit.value.n.value });
      valueSources[id] = { basis: "community_agreement", agreeing: hit.set.length };
      agreedSets.set(id, hit.set);
    } else if (pick !== undefined && all.some((v) => v.printed === norm(pick))) {
      // An admin chose one of the submitted values: that exact value, nothing computed.
      const chosen = all.find((v) => v.printed === norm(pick))!;
      state = "published";
      usedAdmin = true;
      published.push({ ...chosen.n });
      const support = all.filter((v) => v.printed === chosen.printed && v.n.unit === chosen.n.unit && v.n.basis === chosen.n.basis);
      valueSources[id] = { basis: "admin", agreeing: support.length };
      agreedSets.set(id, support);
    } else if ([...groups.values()].some((vals) => closeTriple(vals))) state = "close_not_identical";
    if (state !== "published" && [...groups.values()].some((vals) => vals.some((x, i) => vals.slice(i + 1).some((y) => clash(x, y))))) state = "conflict";
    nutrientStates[id] = state;
  }

  const essentialsPresent = ESSENTIALS.filter((id) => ids.includes(id));
  const complete = published.length > 0 && essentialsPresent.every((id) => nutrientStates[id] === "published");
  let version: NewVersion | null = null;
  if (complete && !(latest && sameNutrients(latest.nutrients, published))) {
    const support = new Set([...agreedSets.values()].flat().map((v) => v.cid));
    const supporters = eligible.filter((e) => support.has(e.id));
    const tagSets = new Set(supporters.map((e) => [...e.categoryTags].sort().join(",")));
    const lead = [...supporters].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id))[0];
    version = {
      basis: usedAdmin ? "admin" : "community_agreement",
      name: lead.name,
      brand: lead.brand,
      variant: lead.variant,
      categoryTags: tagSets.size === 1 ? [...supporters[0].categoryTags].sort() : [],
      nutrients: published.sort((a, b) => a.nutrientId.localeCompare(b.nutrientId)),
      valueSources,
      evidence: [...agreedSets.entries()].flatMap(([nutrientId, set]) => set.map((v) => ({ nutrientId, contributionId: v.cid }))),
    };
  }

  const statusUpdates: ConsensusResult["statusUpdates"] = [];
  const agreedIds = new Set([...agreedSets.values()].flat().map((v) => v.cid));
  for (const e of eligible) {
    const next: ContributionStatus = conflicted.has(e.id) ? "conflict" : complete && agreedIds.has(e.id) ? "agreed" : e.status;
    if (next !== e.status) statusUpdates.push({ id: e.id, status: next });
  }
  return { eligible: eligible.map((e) => e.id), nutrientStates, statusUpdates, version };
}
