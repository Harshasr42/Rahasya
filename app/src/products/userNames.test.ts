import { beforeEach, describe, expect, it } from "vitest";
import { _resetUserNames, cleanUserName, getUserName, setUserName } from "./userNames";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  _resetUserNames();
});

describe("user-added names (Dairy Milk has no name in its record)", () => {
  it("stores a name on the device by barcode", () => {
    expect(setUserName("7622202818332", "  Dairy   Milk  ")).toBe(true);
    expect(getUserName("7622202818332")).toBe("Dairy Milk");
    _resetUserNames();
    expect(getUserName("7622202818332")).toBe("Dairy Milk"); // survives a reload
  });
  it("an empty name removes it", () => {
    setUserName("7622202818332", "x");
    setUserName("7622202818332", "  ");
    expect(getUserName("7622202818332")).toBeNull();
  });
  it("rejects non-barcode keys and strips markup", () => {
    expect(setUserName("abc", "x")).toBe(false);
    expect(cleanUserName("<b>Hi</b>")).toBe("bHi/b");
  });
  it("drops tampered entries", () => {
    store.set("rahasya.userNames.v1", JSON.stringify({ "7622202818332": { name: 5 }, "1234": { name: "ok", addedAt: "2026-01-01" } }));
    _resetUserNames();
    expect(getUserName("7622202818332")).toBeNull();
    expect(getUserName("1234")).toBe("ok");
  });
});
