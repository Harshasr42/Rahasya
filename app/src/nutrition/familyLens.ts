// Family Lens — doc 02 §3, doc 03 §5.6 (T-24). Absolute amounts always; % only against the person's own target.
// Pure and serialisable: used by /api/calc (server, consent-enforced) and by fixture mode.
import type { NutrientId, NutrientRecord, Portion } from "@/types/nutrition";
import { NUTRIENT_IDS } from "@/types/nutrition";
import { percentOfTarget } from "./engine";
import { formatNutrient } from "./format";
import { calculatedValue, convertedEnergy, type DisplayedValue, type Provenance } from "./provenance";

export interface LensTarget {
  nutrientId: string;
  value: string;
  unit: string;
  timeBasis: "per_day";
  origin: string;
}
export interface LensMember {
  profileId: string;
  displayName: string;
  isIllustrative: boolean;
  portion: Portion;
  targets: LensTarget[];
}

export interface LensRow {
  nutrientId: NutrientId;
  printedName: string;
  kind: DisplayedValue["kind"];
  display: string;
  unit: string | null;
  unrounded: string | null;
  provenance: Provenance;
  converted: { display: string; unrounded: string; expression: string } | null;
  percentOfTarget: string | null;
}
export interface LensMemberResult {
  profileId: string;
  displayName: string;
  isIllustrative: boolean;
  portion: Portion;
  rows: LensRow[];
}

/** One row per nutrient: the first record that can be calculated for the portion, else the first record (shows its reason). */
function pick(records: NutrientRecord[], id: NutrientId, portion: Portion): ReturnType<typeof calculatedValue> | null {
  const rows = records.filter((r) => r.nutrientId === id);
  if (!rows.length) return null;
  let first: ReturnType<typeof calculatedValue> | null = null;
  for (const r of rows) {
    const c = calculatedValue(r, portion);
    if (!c.calc.blocked) return c;
    first ??= c;
  }
  return first;
}

export function familyLens(records: NutrientRecord[], members: LensMember[]): LensMemberResult[] {
  return members.map((m) => ({
    profileId: m.profileId,
    displayName: m.displayName,
    isIllustrative: m.isIllustrative,
    portion: m.portion,
    rows: NUTRIENT_IDS.flatMap((id) => {
      const dv = pick(records, id, m.portion);
      if (!dv) return [];
      const conv = convertedEnergy(dv);
      const target = m.targets.find((t) => t.nutrientId === id);
      const pct =
        dv.unrounded && target
          ? percentOfTarget(dv.unrounded, dv.unit, { value: target.value, unit: target.unit, timeBasis: target.timeBasis, type: target.origin })
          : null;
      return [
        {
          nutrientId: id,
          printedName: dv.printedName,
          kind: dv.kind,
          display: dv.display,
          unit: dv.unit,
          unrounded: dv.unrounded?.toString() ?? null,
          provenance: dv.provenance,
          converted: conv && conv.unrounded ? { display: conv.display, unrounded: conv.unrounded.toString(), expression: conv.provenance.expression ?? "" } : null,
          percentOfTarget: pct ? formatNutrient(pct, "%") : null,
        },
      ];
    }),
  }));
}
