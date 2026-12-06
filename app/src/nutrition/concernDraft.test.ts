import { describe, expect, it } from "vitest";
import { guardDraft, templateDraft, type DraftInput } from "./concernDraft";

const input: DraftInput = {
  categoryLabel: "Misleading claim",
  userText: "The pack says 0 g sugar but the first ingredient is dextrose.",
  facts: ["Product: Glucon-D", "Batch: AB12", "Expiry date: not available", "Describe: The pack says 0 g sugar but the first ingredient is dextrose."],
};

describe("concern draft guard", () => {
  it("accepts a draft that only uses the facts and the user's words", () => {
    expect(guardDraft("Dear Officer, Glucon-D (batch AB12) says 0 g sugar but dextrose comes first. Please check.", input)).toEqual({ ok: true });
  });
  it("drops invented numbers", () => expect(guardDraft("It has 45 g of sugar per 100 g.", input)).toEqual({ ok: false, reason: "invented_number" }));
  it.each(["This complaint has been submitted.", "The product is unsafe.", "I will take legal action.", "Verified by RAHASYA."])("forbidden: %s", (s) =>
    expect(guardDraft(s, input)).toEqual({ ok: false, reason: "forbidden_wording" }),
  );
  it("empty and too long", () => {
    expect(guardDraft("  ", input).ok).toBe(false);
    expect(guardDraft("a".repeat(1501), input)).toEqual({ ok: false, reason: "too_long" });
  });
  it("the template passes its own guard, skips missing fields, never claims submission", () => {
    const d = templateDraft(input, "not available");
    expect(guardDraft(d, input)).toEqual({ ok: true });
    expect(d).not.toContain("Expiry date");
    expect(d).toContain("Batch: AB12");
  });
});
