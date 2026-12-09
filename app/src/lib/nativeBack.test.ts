import { afterEach, describe, expect, it, vi } from "vitest";
import { onNativeBack } from "./nativeBack";

function stub(dialogOpen: boolean) {
  const window = { dispatchEvent: vi.fn(), history: { back: vi.fn() } };
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", { querySelector: () => (dialogOpen ? {} : null) });
  vi.stubGlobal("KeyboardEvent", class { constructor(public type: string, public init: { key: string }) {} });
  return window;
}

describe("Android back button", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("closes an open dialog and stays on the screen", () => {
    const window = stub(true);
    const minimize = vi.fn();
    onNativeBack(true, minimize);
    expect(window.dispatchEvent.mock.calls[0][0]).toMatchObject({ type: "keydown", init: { key: "Escape" } });
    expect(window.history.back).not.toHaveBeenCalled();
    expect(minimize).not.toHaveBeenCalled();
  });
  it("goes back, and leaves the app only from the first screen", () => {
    const window = stub(false);
    const minimize = vi.fn();
    onNativeBack(true, minimize);
    expect(window.history.back).toHaveBeenCalledOnce();
    onNativeBack(false, minimize);
    expect(minimize).toHaveBeenCalledOnce();
  });
});
