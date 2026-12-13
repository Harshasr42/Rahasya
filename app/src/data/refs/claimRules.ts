import type { RefMeta } from "./meta";

export const CLAIM_RULES_META: RefMeta = {
  id: "fssai-claims-schedule-1",
  title: "Food Safety and Standards (Advertising and Claims) Regulations, 2018 — Schedule I (nutrient content claims), regulation 6 (non-addition claims)",
  sourceUrl: "https://www.fssai.gov.in/upload/uploadfiles/files/Compendium_Advertising_Claims_Regulations_14_12_2022.pdf",
  version: "Compendium Version IV (14.12.2022); Schedule I as substituted by F. No. Std/SP-08/A-1.2019/N-03, dated 13 December 2022",
  retrievedAt: "2026-12-13",
  status: "verified",
  notes:
    "Read from the FSSAI compendium text on 2026-12-13. Only rows that can be checked against a nutrition table are entered. " +
    "Schedule I sugars 'low' is 5 g/100 g (solids) or 2.5 g/100 ml (liquids) in this version. " +
    "Left out on purpose: protein, vitamin and mineral claims (need RDA values), omega-3/MUFA/PUFA/DHA, probiotics, GI, lactose and gluten (not on a nutrition table). " +
    "The saturated-fat share of energy uses fat = 9 kcal/g from FSS (Labelling and Display) Regulations, 2020, regulation 5(3)(e)(i).",
};

/** A Schedule I limit in g (kcal for energy) per 100 g of solid / per 100 ml of liquid; null = no condition for that form. */
export interface Limit {
  nutrient: "energy" | "total_fat" | "saturated_fat" | "trans_fat" | "cholesterol" | "total_sugars" | "sodium" | "fibre";
  op: "lte" | "lt" | "gte";
  solid: string | null;
  liquid: string | null;
  /** Fibre "source" / "high" may also be met per 100 kcal. */
  per100kcal?: string;
}

export interface ClaimRule {
  /** Schedule I serial number and the claim word, for the citation line. */
  cite: string;
  /** Every limit must hold (e.g. cholesterol free = cholesterol AND saturated fat). */
  all: Limit[];
  /** Also requires ≤ 10 % of energy from saturated fat (cholesterol low/free, saturated fat low). */
  satEnergyMax10?: true;
  /** Trans fat free: edible oils/fats get 1 g instead of 0.2 g; a value in between cannot be judged without the category. */
  oilLimit?: string;
}

/** Schedule I conditions. Numbers copied from the regulation text; do not edit without re-reading the source. */
export const CLAIM_RULES = {
  energy_low: { cite: "Schedule I, 1, Energy — Low", all: [{ nutrient: "energy", op: "lte", solid: "40", liquid: "20" }] },
  energy_free: { cite: "Schedule I, 1, Energy — Free", all: [{ nutrient: "energy", op: "lte", solid: null, liquid: "4" }] },
  fat_low: { cite: "Schedule I, 2, Fat — Low", all: [{ nutrient: "total_fat", op: "lte", solid: "3", liquid: "1.5" }] },
  fat_free: { cite: "Schedule I, 2, Fat — Free", all: [{ nutrient: "total_fat", op: "lte", solid: "0.5", liquid: "0.5" }] },
  cholesterol_low: {
    cite: "Schedule I, 3, Cholesterol — Low",
    all: [
      { nutrient: "cholesterol", op: "lte", solid: "0.02", liquid: "0.01" },
      { nutrient: "saturated_fat", op: "lte", solid: "1.5", liquid: "0.75" },
    ],
    satEnergyMax10: true,
  },
  cholesterol_free: {
    cite: "Schedule I, 3, Cholesterol — Free",
    all: [
      { nutrient: "cholesterol", op: "lte", solid: "0.005", liquid: "0.005" },
      { nutrient: "saturated_fat", op: "lte", solid: "1.5", liquid: "0.75" },
    ],
    satEnergyMax10: true,
  },
  saturated_fat_low: { cite: "Schedule I, 4, Saturated fat — Low", all: [{ nutrient: "saturated_fat", op: "lte", solid: "1.5", liquid: "0.75" }], satEnergyMax10: true },
  saturated_fat_free: { cite: "Schedule I, 4, Saturated fat — Free", all: [{ nutrient: "saturated_fat", op: "lte", solid: "0.1", liquid: "0.1" }] },
  trans_fat_free: { cite: "Schedule I, 6, Trans fat — Free", all: [{ nutrient: "trans_fat", op: "lt", solid: "0.2", liquid: "0.2" }], oilLimit: "1" },
  sugars_low: { cite: "Schedule I, 10, Sugars — Low", all: [{ nutrient: "total_sugars", op: "lte", solid: "5", liquid: "2.5" }] },
  sugars_free: { cite: "Schedule I, 10, Sugars — Free", all: [{ nutrient: "total_sugars", op: "lte", solid: "0.5", liquid: "0.5" }] },
  sodium_low: { cite: "Schedule I, 13, Sodium — Low", all: [{ nutrient: "sodium", op: "lte", solid: "0.12", liquid: "0.12" }] },
  sodium_very_low: { cite: "Schedule I, 13, Sodium — Very low", all: [{ nutrient: "sodium", op: "lte", solid: "0.04", liquid: "0.04" }] },
  sodium_free: { cite: "Schedule I, 13, Sodium — Sodium free", all: [{ nutrient: "sodium", op: "lte", solid: "0.005", liquid: "0.005" }] },
  fibre_source: { cite: "Schedule I, 14, Dietary fibre — Source", all: [{ nutrient: "fibre", op: "gte", solid: "3", liquid: "1.5", per100kcal: "1.5" }] },
  fibre_high: { cite: "Schedule I, 14, Dietary fibre — High or Rich", all: [{ nutrient: "fibre", op: "gte", solid: "6", liquid: "3", per100kcal: "3" }] },
} as const satisfies Record<string, ClaimRule>;

/** Regulation 6(1): sugars, and ingredients that contain or substitute for sugars, named in the regulation's examples. */
export const NO_ADDED_SUGAR_EXTRA_TERMS = ["molasses", "jam", "jelly", "sweetened chocolate", "concentrated fruit juice", "fruit juice concentrate", "dried fruit paste"] as const;
/**
 * Regulation 6(2): no added sodium salts (named: sodium chloride, sodium tripolyphosphate) and no ingredients that contain
 * them (named: sauces, pickles, pepperoni, soya sauce, salted fish, fish sauce) or substitute for salt (named: seaweed).
 * Any ingredient naming "sodium" is a sodium salt; "salt" covers common salt, iodised salt, rock salt, black salt.
 */
export const NO_ADDED_SALT_TERMS = ["salt", "sodium", "sauce", "pickle", "pepperoni", "salted fish", "seaweed"] as const;

export const CLAIM_RULE_SOURCES = {
  schedule1: "FSSAI (Advertising and Claims) Regulations, 2018, Schedule I",
  reg6_1: "FSSAI (Advertising and Claims) Regulations, 2018, regulation 6(1)",
  reg6_2: "FSSAI (Advertising and Claims) Regulations, 2018, regulation 6(2)",
} as const;
