// Basket-to-family check: the same F1 rules (productFit) over a shared basket, run ON THE CUSTOMER'S DEVICE against
// THEIR Family Lens members. Label facts only (allergens, diet, child flags, contradictions): no day limits here. Kept out of src/retail so shared bill code never touches family data.
import { TRACKED, type LoggedAmount, type Member, type TrackedNutrient } from "./model";
import { memberFit, type FitState } from "./productFit";
import type { BasketItem } from "@/retail/billCard";

export interface FamilyRow {
  memberId: string;
  name: string;
  avoid: string[];
  check: string[];
  fits: number;
}
type FitMemberIn = Pick<Member, "id" | "name" | "ageBand" | "diet" | "allergens" | "references" | "age">;

/** Per member, which items to avoid / check. Runs wherever the members live: on the device. Nothing is sent anywhere. */
export function familyCheck(basket: BasketItem[], members: FitMemberIn[]): FamilyRow[] {
  return members.map((m) => {
    const row: FamilyRow = { memberId: m.id, name: m.name, avoid: [], check: [], fits: 0 };
    for (const b of basket) {
      const amounts = Object.fromEntries(TRACKED.map((id): [TrackedNutrient, LoggedAmount] => [id, { value: b.amounts[id] ?? null, formula: null }])) as Record<TrackedNutrient, LoggedAmount>;
      const fit = memberFit({ ingredients: b.ing, allergenTags: b.allergens, tracesTags: b.traces, sanity: b.suspicious ? { state: "suspicious" } : null, amounts }, m, undefined, undefined, { limits: false });
      const state: FitState = fit.state;
      if (state === "avoid") row.avoid.push(b.name);
      else if (state === "check") row.check.push(b.name);
      else row.fits++;
    }
    return row;
  });
}

