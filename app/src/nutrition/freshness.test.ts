import { describe, expect, it } from "vitest";
import { freshnessOf } from "./freshness";
import { calculate } from "./engine";
import { confirmRecord } from "./provenance";
import { EVIDENCE_RANK, type NutrientRecord } from "@/types/nutrition";
import { rec } from "./testkit";

const today = new Date("2026-12-05T00:00:00Z");

describe("freshness", () => {
  it("no retrieval → not_checked (never a fresh date)", () => {
    expect(freshnessOf(null, today).status).toBe("not_checked");
    expect(freshnessOf("garbage", today).status).toBe("not_checked");
    expect(freshnessOf("2027-01-01T00:00:00Z", today).status).toBe("not_checked");
  });
  it("recent → fresh; old → stale", () => {
    expect(freshnessOf("2026-12-01T00:00:00Z", today)).toMatchObject({ status: "fresh", ageDays: 4 });
    expect(freshnessOf("2026-01-01T00:00:00Z", today, 180).status).toBe("stale");
  });
});

describe("external community records (OFF)", () => {
  const off = (over: Partial<NutrientRecord> = {}): NutrientRecord =>
    rec({ source: "open_food_facts", extractionState: "external_record", evidenceStatus: "external_community", ...over });

  it("is calculable only as a labelled external record from OFF", () => {
    const c = calculate(off({ declaredValue: "20", basis: "per_100g" }), { kind: "quantity", value: "50", unit: "g" });
    expect(c.blocked).toBe(false);
    if (!c.blocked) expect(c.value.toString()).toBe("10");
    // the external state on any other source is not trusted
    expect(calculate(off({ source: "package_photo" }), { kind: "quantity", value: "50", unit: "g" }).blocked).toBe(true);
  });
  it("never ranks as verified", () => {
    expect(EVIDENCE_RANK.external_community).toBeLessThan(EVIDENCE_RANK.double_transcribed);
    expect(EVIDENCE_RANK.external_community).toBe(0);
  });
  it("missing OFF nutrient stays missing, not zero", () => {
    const c = calculate(off({ declaredValue: null, unavailableReason: "not_declared" }), { kind: "quantity", value: "50", unit: "g" });
    expect(c.blocked).toBe(true);
    expect(c.value).toBeNull();
  });
  it("user confirmation against packet keeps the OFF source", () => {
    const c = confirmRecord(off({ declaredValue: "20" }));
    expect(c.source).toBe("open_food_facts");
    expect(c.evidenceStatus).toBe("user_confirmed_against_package");
    expect(c.extractionState).toBe("user_confirmed");
  });
});
