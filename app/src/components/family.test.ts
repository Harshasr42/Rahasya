import { describe, expect, it } from "vitest";
import { sampleFamily } from "./family";
import { INITIAL, type AppData } from "./AppState";

describe("family members (on-device household)", () => {
  it("add → remove → add again: removed member is gone, ids never collide", async () => {
    let data: AppData = { ...INITIAL };
    const update = (f: (d: AppData) => Partial<AppData>) => (data = { ...data, ...f(data) });
    await sampleFamily(data, update).add("Appa", true);
    await sampleFamily(data, update).add("Amma", true);
    const [appa, amma] = data.sampleProfiles;
    await sampleFamily(data, update).remove(appa.id);
    expect(data.sampleProfiles.map((p) => p.displayName)).toEqual(["Amma"]);
    await sampleFamily(data, update).add("Ravi", true);
    const ids = data.sampleProfiles.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(amma.id);
  });
});
