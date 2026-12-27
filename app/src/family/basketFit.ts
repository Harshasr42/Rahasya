// Basket-to-family check: the same F1 rules (productFit) over a basket, run ON THE CUSTOMER'S DEVICE against THEIR Family
// Lens members. Label facts only (allergens, diet, child flags, contradictions): no day limits here. Kept out of src/retail
// so shared bill code never touches family data.
import { unreadable } from "@/nutrition/labelIntel";
import type { CheckItem } from "@/retail/basketItems";
import { TRACKED, type LoggedAmount, type Member, type TrackedNutrient } from "./model";
import { memberFit, type FitReason } from "./productFit";

export interface Finding {
  name: string;
  reason: FitReason;
}
export interface FamilyRow {
  memberId: string;
  name: string;
  avoid: Finding[];
  check: Finding[];
  /** Nothing found on a label we could read. */
  fits: number;
  /** No confirmed record, or no ingredient list we can read: nothing is claimed about these. */
  unchecked: string[];
}
export type FitMemberIn = Pick<Member, "id" | "name" | "ageBand" | "diet" | "allergens" | "references" | "age">;

/** Per member, which items to avoid / check. Runs wherever the members live: on the device. Nothing is sent anywhere. */
export function familyCheck(basket: CheckItem[], members: FitMemberIn[]): FamilyRow[] {
  return members.map((m) => {
    const row: FamilyRow = { memberId: m.id, name: m.name, avoid: [], check: [], fits: 0, unchecked: [] };
    for (const b of basket) {
      const amounts = Object.fromEntries(TRACKED.map((id): [TrackedNutrient, LoggedAmount] => [id, { value: b.amounts[id] ?? null, formula: null }])) as Record<TrackedNutrient, LoggedAmount>;
      const fit = memberFit({ ingredients: b.ing, allergenTags: b.allergens, tracesTags: b.traces, clears: b.clears, estimated: b.estimated, sanity: b.suspicious ? { state: "suspicious" } : null, amounts }, m, undefined, undefined, { limits: false });
      const reason = fit.reasons[0];
      if (fit.state === "avoid") row.avoid.push({ name: b.name, reason });
      else if (b.unknown) row.unchecked.push(b.name);
      else if (reason) row.check.push({ name: b.name, reason });
      else if (!b.ing || unreadable(b.ing)) row.unchecked.push(b.name);
      else row.fits++;
    }
    return row;
  });
}
