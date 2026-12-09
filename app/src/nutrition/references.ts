// Reference values for Family Lens. Every reference has a TYPE, a source, a version, who it applies to and a citation.
// Rules (FINAL-BUILD-PLAN §5):
// - Children never get adult values. A band with no cited reference shows "No reference set" and asks the user.
// - Total, added and free sugars are separate: a label's total sugars is never compared with a free-sugars limit.
// - ICMR-NIN values are NOT reproduced: the project's reference registry records that NIN's written permission is
//   required (src/data/references.ts, licenceStatus "permission_required"). Users can enter a number they were given.
// - "Reference values, not medical advice."
// All arithmetic is Decimal and deterministic; derived references show their formula.
import Decimal from "decimal.js";
import type { AgeBand, Member, PersonalReference, ReferenceType, TrackedNutrient } from "@/family/model";

export interface Citation {
  source: string;
  version: string;
  where: string;
  url: string;
}
export interface ResolvedReference {
  nutrientId: TrackedNutrient;
  type: ReferenceType;
  /** Per day, canonical unit (kcal for energy, g otherwise). */
  value: string;
  label: "who" | "your_limit" | "your_target" | "your_estimate" | "who_derived";
  citation: Citation | null;
  /** For derived references: the deterministic formula, e.g. "10% × 2000 kcal ÷ 9 kcal/g". */
  formula: string | null;
  origin: PersonalReference["origin"] | "system";
}

export const WHO_SODIUM: Citation = {
  source: "WHO. Guideline: Sodium intake for adults and children",
  version: "2012 (reaffirmed in the 2023 WHO global report on sodium intake reduction)",
  where: "Recommendation 1: adults (≥ 16 years) consume < 2 g sodium/day",
  url: "https://www.who.int/publications/i/item/9789241504836",
};
export const WHO_FATS: Citation = {
  source: "WHO. Saturated fatty acid and trans-fatty acid intake for adults and children: WHO guideline",
  version: "2023",
  where: "Saturated fat < 10% of total energy intake; trans fat < 1% of total energy intake",
  url: "https://www.who.int/publications/i/item/9789240073630",
};

/** WHO's adult sodium recommendation applies from 16 years; our 14–17 band straddles that, so it gets none. */
const WHO_ADULT_BANDS: readonly AgeBand[] = ["adult", "older_adult"];

const typeLabel = (r: PersonalReference): ResolvedReference["label"] =>
  r.type === "personal_limit" ? "your_limit" : r.type === "recommended_intake" ? "your_target" : "your_estimate";

/** The reference used for one member and nutrient, or null ("No reference set"). A personal number always wins. */
export function resolveReference(m: Pick<Member, "ageBand" | "references">, id: TrackedNutrient): ResolvedReference | null {
  const own = m.references.find((r) => r.nutrientId === id);
  if (own) return { nutrientId: id, type: own.type, value: own.value, label: typeLabel(own), citation: null, formula: null, origin: own.origin };
  const adult = WHO_ADULT_BANDS.includes(m.ageBand);
  if (id === "sodium" && adult) return { nutrientId: id, type: "upper_limit", value: "2", label: "who", citation: WHO_SODIUM, formula: null, origin: "system" };
  // Saturated / trans fat limits are a share of energy: only derivable when the member has their own energy figure.
  const energy = m.references.find((r) => r.nutrientId === "energy");
  if ((id === "saturated_fat" || id === "trans_fat") && adult && energy) {
    const share = id === "saturated_fat" ? "0.10" : "0.01";
    const v = new Decimal(energy.value).mul(share).div(9).toDecimalPlaces(1, Decimal.ROUND_DOWN);
    return {
      nutrientId: id,
      type: "upper_limit",
      value: v.toString(),
      label: "who_derived",
      citation: WHO_FATS,
      formula: `${id === "saturated_fat" ? "10%" : "1%"} × ${energy.value} kcal ÷ 9 kcal/g`,
      origin: "system",
    };
  }
  return null;
}

/** Suggestions for a health-note preset: which number to ask for. Never a number of its own. */
export const NOTE_SUGGESTS: Record<string, { nutrientId: TrackedNutrient; type: PersonalReference["type"] }[]> = {
  watching_sugar: [{ nutrientId: "added_sugars", type: "personal_limit" }],
  watching_salt: [{ nutrientId: "sodium", type: "personal_limit" }],
  watching_fat: [{ nutrientId: "saturated_fat", type: "personal_limit" }],
  building_protein: [{ nutrientId: "protein", type: "recommended_intake" }],
  building_fibre: [{ nutrientId: "fibre", type: "recommended_intake" }],
};
