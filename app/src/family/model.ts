// Family Lens data model (device-first; docs/family-data.md). Health information lives on the device. Every record
// carries a stable client UUID, updated_at and device_id so it can later sync without losing or resurrecting data.
import type { NutrientId, NutrientRecord, Portion } from "@/types/nutrition";

/** "unknown": no age given. It gets no age-based reference — an adult is never assumed. */
export const AGE_BANDS = ["unknown", "child_1_3", "child_4_8", "child_9_13", "teen_14_17", "adult", "older_adult"] as const;
export type AgeBand = (typeof AGE_BANDS)[number];
export const SEXES = ["female", "male", "non_binary", "unspecified"] as const;
export type Sex = (typeof SEXES)[number];
export const RELATIONS = ["self", "parent", "child", "grandparent", "partner", "other"] as const;
export type Relation = (typeof RELATIONS)[number];
export const DIETS = ["unspecified", "veg", "egg", "nonveg", "jain", "vegan"] as const;
export type Diet = (typeof DIETS)[number];
/** The FSSAI-declarable allergen groups, as words the user recognises. */
export const ALLERGENS = ["milk", "egg", "peanut", "tree_nut", "wheat_gluten", "soy", "fish", "crustacean", "sesame", "mustard", "sulphite"] as const;
export type Allergen = (typeof ALLERGENS)[number];
/** Health-note presets only SUGGEST which limit to set; they never set a medical number themselves. */
export const HEALTH_NOTES = ["watching_sugar", "watching_salt", "watching_fat", "building_protein", "building_fibre", "balanced"] as const;
export type HealthNote = (typeof HEALTH_NOTES)[number];

export type ReferenceType = "upper_limit" | "recommended_intake" | "estimated_requirement" | "personal_limit";
/** A number the user (or their doctor) set for one member. */
export interface PersonalReference {
  nutrientId: TrackedNutrient;
  type: Exclude<ReferenceType, "upper_limit">;
  /** Decimal string, per day, in the nutrient's canonical unit (kcal for energy, g otherwise). */
  value: string;
  /** "self" (the user), "doctor" (a number a professional gave them). */
  origin: "self" | "doctor";
  setAt: string;
}

/** Nutrients the dashboard tracks. Total, added and free sugars are separate and never stand in for each other. */
export const TRACKED = ["energy", "protein", "total_sugars", "added_sugars", "saturated_fat", "trans_fat", "sodium", "fibre"] as const;
export type TrackedNutrient = (typeof TRACKED)[number] & NutrientId;
export const canonicalUnit = (id: TrackedNutrient) => (id === "energy" ? "kcal" : "g");

export interface SyncMeta {
  id: string;
  updatedAt: string;
  deviceId: string;
  /** Tombstone: a deleted record is kept (without content) so a sync can never bring it back. */
  deletedAt: string | null;
}

export interface Member extends SyncMeta {
  name: string;
  ageBand: AgeBand;
  sex: Sex;
  /** One of a few calm colours for the avatar disc (index). */
  colour: number;
  diet: Diet;
  allergens: Allergen[];
  healthNotes: HealthNote[];
  references: PersonalReference[];
  /** Adults other than the device owner: they agreed to their information being kept here (timestamp). */
  consentAt: string | null;
  isSelf: boolean;
  /** Optional profile details (Phase 4). The photo is a small data URL that stays on this device. */
  age?: number | null;
  relationship?: Relation | null;
  photo?: string | null;
  /** Restrictions the user typed that are not in ALLERGENS. */
  otherAvoid?: string[];
  /** Per-field edit times, for per-field last-write-wins merges. */
  fieldTimes: Partial<Record<MemberField, string>>;
}
export const MEMBER_FIELDS = ["name", "ageBand", "sex", "colour", "diet", "allergens", "healthNotes", "references", "consentAt", "isSelf", "age", "relationship", "photo", "otherAvoid"] as const;
export type MemberField = (typeof MEMBER_FIELDS)[number];

/** Amount of one nutrient in a logged portion, computed by the engine when the entry was added. */
export interface LoggedAmount {
  /** Decimal string in the canonical unit, or null when the product does not declare it (never 0). */
  value: string | null;
  formula: string | null;
}
export interface LogEntry extends SyncMeta {
  memberId: string;
  /** Local calendar day, YYYY-MM-DD. */
  day: string;
  productLabel: string;
  /** Where the product came from: "off:<barcode>", "cat:<id>", a scan id, "local:<uuid>" or a sample id. */
  productRef: string;
  sourceLabel: string;
  portion: Portion;
  amounts: Record<TrackedNutrient, LoggedAmount>;
  /** The product's nutrient records at the time (so a changed portion is recomputed by the engine, not guessed). */
  records: NutrientRecord[];
  sample: boolean;
  /** When the user says it was eaten (ISO). Older entries have none. */
  eatenAt?: string;
}

export function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function localDay(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function lastDays(n: number, today: Date = new Date()): string[] {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(today);
    d.setDate(d.getDate() - (n - 1 - i));
    return localDay(d);
  });
}

export const isAdultBand = (b: AgeBand) => b === "adult" || b === "older_adult";
export const isChildBand = (b: AgeBand) => b.startsWith("child_") || b === "teen_14_17";
export function bandForAge(age: number | null | undefined): AgeBand {
  if (age == null) return "unknown";
  if (age <= 3) return "child_1_3";
  if (age <= 8) return "child_4_8";
  if (age <= 13) return "child_9_13";
  if (age <= 17) return "teen_14_17";
  return age < 60 ? "adult" : "older_adult";
}
