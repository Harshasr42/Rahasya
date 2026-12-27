"use client";
// Client state shared by the screens. An external store kept in sessionStorage (a per-tab convenience only):
// in live mode the server is the source of truth; fixture state is sample data.
// useSyncExternalStore reads it without a hydration mismatch (server snapshot = INITIAL) without setState-in-effect.
import { FIXTURES_ENABLED } from "@/fixtures/gate";
import { createContext, useCallback, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import type { IdentityHandoff, PackText, ProductEntry, ProductInfo } from "@/contracts";
import type { RecoveryContext } from "@/products/recovery";
import type { FixtureName } from "@/fixtures";
import type { NutrientId, NutrientRecord, Portion } from "@/types/nutrition";
import type { LensTarget } from "@/nutrition/familyLens";
import type { Goal } from "@/nutrition/alternatives";
import type { MatchInfo } from "@/lib/match";
import type { ResolvedInfo } from "@/lib/productView";
import type { WebState } from "@/lib/nutrition-resolver/orchestrator";
import type { EntryView, IdentityBlock } from "@/products/response";
import type { Decision, FieldResult } from "@/nutrition/labelVerify";
import type { Viewed } from "@/components/ComparisonView";

/** Result of checking a database record against the user's packet photo. Both sources are kept unchanged. */
export interface Verification {
  checkedAt: string;
  /** The packet-photo scan the values were read from. */
  labelScanId: string;
  fields: FieldResult[];
  decisions: Partial<Record<string, Decision>>;
  /** The database record's own values, preserved as retrieved. */
  databaseNutrients: NutrientRecord[];
}

/** Sample modes: label fixtures, a captured OFF record ("barcode") and the sample catalogue ("catalogue"). */
export type SampleName = FixtureName | "barcode" | "catalogue";
export type Mode = { kind: "fixture"; name: SampleName } | { kind: "live" };

export interface SampleProfile {
  id: string;
  displayName: string;
  consent: "granted" | "withdrawn" | "pending";
  targets: LensTarget[];
}

export interface CurrentProduct {
  /** DB scan uuid (live photo/manual), "off:<code>", "cat:<id>", or a sample id. */
  scanId: string;
  product: ProductInfo;
  nutrients: NutrientRecord[];
  /** Essentials the source does not provide (shown as missing, never 0). */
  missingEssentials?: NutrientId[];
  countriesTags?: string[];
  ingredients?: string | null;
  /** Text read from the packet besides the table (T1): statements, veg mark, claims, dates. */
  pack?: PackText;
  /** The source's own allergen and trace tags (e.g. "en:milk"); empty when the source lists none. */
  allergenTags?: string[];
  tracesTags?: string[];
  /** How the packet relates to the community-database record (separate from the OCR / record values themselves). */
  match?: MatchInfo;
  verification?: Verification;
  finding?: ResolvedInfo;
  /** Rows had the wrong "per" and were corrected by code: the user is asked to check them. */
  basisFixed?: boolean;
}

/** The label-photo step (LabelCapture). Kept in app state, so signing in or reloading comes back to the same product. */
export interface CaptureState {
  code: string;
  /** first: every source answered and none has it. down: a source did not answer. known: identified, no nutrition. */
  kind: "first" | "unknown" | "known" | "down" | "store" | "rejected";
  /** Message key of what went wrong, when a source was down. */
  message: string | null;
  retry: boolean;
  web: WebState;
  known: { entry: EntryView; handoff: IdentityHandoff } | null;
  rejected: { identity: IdentityBlock; entries: EntryView[] } | null;
  /** Read from a front-of-pack photo; the ingredient photo comes next. */
  front: { brand: string | null; name: string | null; flavour: string | null } | null;
}

export interface AppData {
  mode: Mode | null;
  scan: CurrentProduct | null;
  retakes: number;
  portions: Record<string, Portion>;
  category: string | null;
  goal: Goal;
  sampleProfiles: SampleProfile[];
  /** The illustrative family is added once; removing everyone must not bring it back. */
  sampleSeeded: boolean;
  sampleList: string[];
  /** A barcode the user typed or scanned — kept across fallbacks so progress is never lost. */
  barcodeDraft: string;
  searchDraft: string;
  /** Two-product compare: the products in slots A and B (kept for this tab). */
  compare: { a: CurrentProduct | null; b: CurrentProduct | null };
  /** Set while the user is picking a product FOR a compare slot (scan / search return here). */
  pickingSlot: "a" | "b" | null;
  /** The database record being checked against a packet photo (kept while the photo is taken). */
  verifyRef: CurrentProduct | null;
  /** How the current product was entered (barcode / photo / search) and the evidence of that input. Metadata only. */
  entry: ProductEntry | null;
  /** WHO the product is, as settled by discovery (+ the user's choice). Separate from `entry` (how it came in) and from
   *  nutrition. Never a verification of any value. null = identity not established (label-only or sample). */
  identity: IdentityHandoff | null;
  /** What to keep when identification failed or was rejected (barcode, query, turned-down candidates, provider outcomes). */
  recovery: RecoveryContext | null;
  capture: CaptureState | null;
  /** Scan Food "Checking for" (Stitch): the family member a check is for, carried to Calculate Portion. Never logs. */
  checkingFor: string | null;
  /** The comparison opened from Choose Better, Saved or recent comparisons (a snapshot of both products). */
  comparison: { snapshot: Viewed; from: "choose" | "saved" | "history" } | null;
}

const KEY = "rahasya.state.v1";
export const INITIAL: AppData = {
  mode: null,
  scan: null,
  retakes: 0,
  portions: {},
  category: null,
  goal: "total_sugars",
  sampleProfiles: [],
  sampleSeeded: false,
  sampleList: [],
  barcodeDraft: "",
  searchDraft: "",
  compare: { a: null, b: null },
  pickingSlot: null,
  verifyRef: null,
  entry: null,
  identity: null,
  recovery: null,
  capture: null,
  checkingFor: null,
  comparison: null,
};

// ---- external store ----
let state: AppData | null = null;
const listeners = new Set<() => void>();
function load(): AppData {
  if (state) return state;
  try {
    const raw = sessionStorage.getItem(KEY);
    state = raw ? { ...INITIAL, ...(JSON.parse(raw) as Partial<AppData>) } : INITIAL;
    if (!FIXTURES_ENABLED && state.mode?.kind === "fixture") state = INITIAL; // never show sample data as real
  } catch {
    state = INITIAL; // storage unavailable: start fresh
  }
  return state;
}
function write(next: AppData) {
  state = next;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable: state lives in memory only */
  }
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const serverSnapshot = () => INITIAL;
const noop = () => () => {};

interface Ctx {
  data: AppData;
  update: (patch: Partial<AppData> | ((d: AppData) => Partial<AppData>)) => void;
  reset: (mode: Mode | null) => void;
  ready: boolean;
}

const AppCtx = createContext<Ctx | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const data = useSyncExternalStore(subscribe, load, serverSnapshot);
  // false during SSR and hydration, true once the client store is readable.
  const ready = useSyncExternalStore(noop, () => true, () => false);
  const update = useCallback<Ctx["update"]>((patch) => {
    const d = load();
    write({ ...d, ...(typeof patch === "function" ? patch(d) : patch) });
  }, []);
  // A new product resets the product state, but never the compare slots the user is building.
  const reset = useCallback<Ctx["reset"]>(
    (mode) => write({ ...INITIAL, mode, barcodeDraft: load().barcodeDraft, searchDraft: load().searchDraft, compare: load().compare, pickingSlot: load().pickingSlot, verifyRef: load().verifyRef, recovery: load().recovery, capture: load().capture, checkingFor: load().checkingFor, comparison: load().comparison }),
    [],
  );
  const value = useMemo(() => ({ data, update, reset, ready }), [data, update, reset, ready]);
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp(): Ctx {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp outside provider");
  return c;
}

/**
 * Where to go after a product was found. If the user was picking a product for a compare slot, it goes into that
 * slot and they return to /compare; otherwise Quick View.
 */
export function destinationAfterFind(current: CurrentProduct, update: Ctx["update"]): "/compare" | "/product" {
  const slot = load().pickingSlot;
  // An estimate is never compared, so it never fills a slot.
  if (!slot || current.product.dataSource === "estimate") return "/product";
  update((d) => ({ compare: { ...d.compare, [slot]: current }, pickingSlot: null, comparison: null }));
  return "/compare";
}
