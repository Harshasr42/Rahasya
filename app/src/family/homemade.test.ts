import { describe, expect, it } from "vitest";
import { amountsFor } from "./amounts";
import { homemadePortion, homemadeRecords } from "./homemade";

const at = "2026-12-09T10:00:00.000Z";

describe("homemade food records", () => {
  it("keeps a typed 0, leaves a blank unavailable and scales per bowl", () => {
    const records = homemadeRecords("home:dal", { energy: "193", added_sugars: "0", sodium: "280" }, "bowl", at);
    const a = amountsFor(records, homemadePortion("bowl", "2"));
    expect(a.energy.value).toBe("386");
    expect(a.added_sugars.value).toBe("0");
    expect(a.sodium.value).toBe("0.56");
    expect(a.protein.value).toBeNull();
  });
  it("reads gram portions as per 100 g", () => {
    const records = homemadeRecords("home:khichdi", { protein: "4" }, "g", at);
    expect(amountsFor(records, homemadePortion("g", "180")).protein.value).toBe("7.2");
  });
  it("rejects non-numbers as unavailable", () => {
    expect(homemadeRecords("home:x", { fibre: "-1" }, "cup", at).find((r) => r.nutrientId === "fibre")?.declaredValue).toBeNull();
  });
});
