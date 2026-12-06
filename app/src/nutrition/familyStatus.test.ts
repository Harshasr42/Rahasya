import { describe, expect, it } from "vitest";
import { familyStatus } from "./familyStatus";
import { resolveReference, type ResolvedReference } from "./references";
import type { Member, PersonalReference } from "@/family/model";

const ref = (type: ResolvedReference["type"], value = "100"): ResolvedReference => ({ nutrientId: "sodium", type, value, label: "who", citation: null, formula: null, origin: "system" });
const day = (value: string | null, complete = true, entries = 1) => ({ value, complete, entries });

describe("familyStatus — boundaries (upper and personal limits only get green/amber/red)", () => {
  it.each([
    ["49.9", "ok", "49.9"],
    ["49.96", "ok", "50.0"], // unrounded value decides
    ["50", "caution", "50.0"],
    ["100", "caution", "100.0"],
    ["100.1", "over", "100.1"],
  ])("%s %% of an upper limit → %s", (v, status, pct) => {
    expect(familyStatus(day(v), ref("upper_limit"))).toMatchObject({ status, percent: pct });
    expect(familyStatus(day(v), ref("personal_limit")).status).toBe(status);
  });
  it("recommended intake: 100 % is 'reached', 150 % is still 'reached' (never red)", () => {
    expect(familyStatus(day("100"), ref("recommended_intake")).status).toBe("reached");
    expect(familyStatus(day("150"), ref("recommended_intake")).status).toBe("reached");
    expect(familyStatus(day("40"), ref("recommended_intake")).status).toBe("progress");
  });
  it("estimated requirement is always neutral", () => {
    expect(familyStatus(day("180"), ref("estimated_requirement")).status).toBe("neutral");
  });
  it("missing value → incomplete, never coloured", () => {
    expect(familyStatus(day(null, false, 2), ref("upper_limit"))).toEqual({ status: "incomplete", percent: null, fill: 0 });
  });
  it("no reference → no_reference", () => expect(familyStatus(day("10"), null).status).toBe("no_reference"));
  it("nothing logged yet", () => expect(familyStatus(day(null, false, 0), ref("upper_limit")).status).toBe("none_logged"));
  it("bar fill is capped at 1", () => expect(familyStatus(day("250"), ref("upper_limit")).fill).toBe(1));
});

const member = (ageBand: Member["ageBand"], references: PersonalReference[] = []) => ({ ageBand, references });
const pr = (nutrientId: PersonalReference["nutrientId"], type: PersonalReference["type"], value: string): PersonalReference => ({ nutrientId, type, value, origin: "self", setAt: "2026-12-06" });

describe("references — cited, typed, never adult values for children", () => {
  it("adult sodium → WHO < 2 g/day upper limit with citation", () => {
    const r = resolveReference(member("adult"), "sodium")!;
    expect([r.type, r.value, r.label]).toEqual(["upper_limit", "2", "who"]);
    expect(r.citation?.url).toMatch(/who\.int/);
  });
  it.each(["child_1_3", "child_4_8", "child_9_13", "teen_14_17"] as const)("child band %s → no reference (asks the user)", (b) => {
    expect(resolveReference(member(b), "sodium")).toBeNull();
  });
  it("a personal limit wins over the WHO value", () => {
    const r = resolveReference(member("adult", [pr("sodium", "personal_limit", "1.5")]), "sodium")!;
    expect([r.type, r.value, r.label]).toEqual(["personal_limit", "1.5", "your_limit"]);
  });
  it("a child with a limit the parent entered gets it", () => {
    expect(resolveReference(member("child_4_8", [pr("sodium", "personal_limit", "1.2")]), "sodium")?.value).toBe("1.2");
  });
  it("saturated fat limit is derived only from the member's own energy figure (10 % × kcal ÷ 9)", () => {
    expect(resolveReference(member("adult"), "saturated_fat")).toBeNull();
    const r = resolveReference(member("adult", [pr("energy", "estimated_requirement", "2000")]), "saturated_fat")!;
    expect([r.value, r.formula]).toEqual(["22.2", "10% × 2000 kcal ÷ 9 kcal/g"]);
  });
  it("total sugars and added sugars have no system reference (never compared with a free-sugars limit)", () => {
    expect(resolveReference(member("adult"), "total_sugars")).toBeNull();
    expect(resolveReference(member("adult"), "added_sugars")).toBeNull();
  });
});
