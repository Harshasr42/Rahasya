// T1 packet text ↔ scans row (migration 0008 columns). Pure mapping; no database.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PackText } from "@/contracts";
import { packToRow, rowToPack, SCAN_COLS, scanCols } from "./scanRows";

const pack: PackText = {
  ingredients: "Oats, sugar",
  allergenStatement: "Contains gluten",
  mayContainStatement: null,
  vegMark: "green",
  claims: ["High in fibre"],
  bestBefore: null,
  mfgDate: "01/12/2026",
  unreadable: ["best_before"],
};

afterEach(() => vi.unstubAllEnvs());

describe("packet text columns", () => {
  it("round-trips through the row", () => {
    expect(rowToPack(packToRow(pack))).toEqual(pack);
  });
  it("a row without the columns (0008 not applied, older scans) has no packet text", () => {
    expect(rowToPack({})).toBeUndefined();
  });
  it("a bad stored value is dropped, not trusted", () => {
    expect(rowToPack({ ...packToRow(pack), veg_mark: "red" })).toBeUndefined();
  });
  it("selects the new columns only when SCANS_PACK_COLUMNS=1", () => {
    expect(scanCols()).toBe(SCAN_COLS);
    vi.stubEnv("SCANS_PACK_COLUMNS", "1");
    expect(scanCols()).toContain("ingredients_text");
  });
});
