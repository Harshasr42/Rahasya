import { describe, expect, it } from "vitest";
import { isTypingTarget, wedgeKey, wedgeStart, type WedgeState } from "./wedge";

function burst(keys: string[], gap: number, start = 1000): (string | null)[] {
  let s: WedgeState = wedgeStart();
  return keys.map((k, i) => {
    const r = wedgeKey(s, k, start + i * gap);
    s = r.state;
    return r.code;
  });
}
const digits = "8901063139374".split("");

describe("wedge parser", () => {
  it("a fast burst of digits + Enter is one scan", () => {
    expect(burst([...digits, "Enter"], 10).filter(Boolean)).toEqual(["8901063139374"]);
  });
  it("slow typing is not a scan", () => {
    expect(burst([...digits, "Enter"], 120).filter(Boolean)).toEqual([]);
  });
  it("a burst that is too short (or long) is ignored", () => {
    expect(burst(["1", "2", "3", "Enter"], 10).filter(Boolean)).toEqual([]);
    expect(burst([..."123456789012345".split(""), "Enter"], 10).filter(Boolean)).toEqual([]);
  });
  it("a non-digit key restarts the buffer", () => {
    expect(burst(["a", ...digits, "Enter"], 10).filter(Boolean)).toEqual(["8901063139374"]);
    expect(burst([...digits.slice(0, 4), "x", ...digits.slice(4), "Enter"], 10).filter(Boolean)).toEqual(["063139374"]);
    expect(burst([...digits.slice(0, 4), "x", "Enter"], 10).filter(Boolean)).toEqual([]);
  });
  it("two scans in a row both come through", () => {
    const keys = [...digits, "Enter", ...digits, "Enter"];
    expect(burst(keys, 10).filter(Boolean)).toHaveLength(2);
  });
  it("typing targets are recognised", () => {
    expect(isTypingTarget({ tagName: "INPUT" } as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget({ tagName: "TEXTAREA" } as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget({ tagName: "DIV", isContentEditable: false } as unknown as EventTarget)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});
