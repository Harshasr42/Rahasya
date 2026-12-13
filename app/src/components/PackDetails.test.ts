// T3 copy: the sentence per claim result and the pre-filled Rahasya Connect concern (en).
import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
import { checkClaims } from "@/nutrition/claims";
import { rec } from "@/nutrition/testkit";
import { claimLine, concernText } from "./PackDetails";

const fat20 = [rec({ nutrientId: "total_fat", declaredValue: "20", declaredUnit: "g", basis: "per_100g" })];

describe("claim check copy", () => {
  it("a mismatch names the printed value, the base and the regulation's limit", () => {
    const [r] = checkClaims(["Low fat"], fat20);
    expect(claimLine(r)).toBe("Total fat: the label gives 20 g per 100 g; this claim needs at most 3 g.");
  });
  it("the pre-filled concern quotes the claim, the printed value and the citation", () => {
    const [r] = checkClaims(["Low fat"], fat20);
    expect(concernText(r)).toBe("The pack says “Low fat”. Its own nutrition table gives Total fat 20 g per 100 g. FSSAI (Advertising and Claims) Regulations, 2018, Schedule I, 2, Fat — Low allows at most 3 g for this claim.");
  });
  it("an ingredient mismatch quotes the ingredient words", () => {
    const [r] = checkClaims(["No added sugar"], [], "Oats, jaggery, salt");
    expect(claimLine(r)).toMatch(/^The ingredients list: .*jaggery/);
    expect(concernText(r)).toMatch(/regulation 6\(1\)/);
  });
  it("a claim with no rule says why it can't be checked", () => {
    const [r] = checkClaims(["Source of protein"], fat20);
    expect(claimLine(r)).toBe("There is no FSSAI rule we can check this claim against.");
  });
});
