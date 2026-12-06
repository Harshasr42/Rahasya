import { afterEach, describe, expect, it, vi } from "vitest";
import { INITIAL } from "@/components/AppState";
import * as photos from "./photoSession";

const file = (n = "a.jpg") => new File([new Uint8Array(10)], n, { type: "image/jpeg" });
const jpeg = () => new Blob([new Uint8Array(5)], { type: "image/jpeg" });
afterEach(() => {
  photos.clear();
  vi.restoreAllMocks();
});

describe("photoSession", () => {
  it("creates one object URL per prepared photo, lazily, and never for the original", () => {
    const create = vi.spyOn(URL, "createObjectURL");
    const ref = photos.put("nutrition", file(), jpeg());
    expect(create).not.toHaveBeenCalled();
    const a = photos.previewUrl(ref);
    expect(photos.previewUrl(ref)).toBe(a);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0]).toBeInstanceOf(Blob);
  });
  it("replacing a slot, removing and clear() revoke the URLs and drop the references", () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL");
    const r1 = photos.put("nutrition", file(), jpeg());
    const u1 = photos.previewUrl(r1)!;
    const r2 = photos.put("nutrition", file("b.jpg"), jpeg()); // replace
    expect(revoke).toHaveBeenCalledWith(u1);
    expect(photos.has(r1)).toBe(false);
    const r3 = photos.put("front", file(), jpeg());
    photos.previewUrl(r2);
    photos.previewUrl(r3);
    photos.remove(r3);
    expect(photos.has(r3)).toBe(false);
    photos.clear();
    expect(photos.size()).toBe(0);
    expect(revoke).toHaveBeenCalledTimes(3);
  });
  it("a missing ref is detectable and never produces a URL (stale ref after a reload)", () => {
    expect(photos.has("gone")).toBe(false);
    expect(photos.previewUrl("gone")).toBeNull();
    expect(photos.getPrepared("gone")).toBeNull();
  });
  it("keeps the original File unaltered as evidence", () => {
    const f = file("evidence.jpg");
    const ref = photos.put("front", f, jpeg());
    expect(photos.getOriginal(ref)).toBe(f);
  });
  it("app state holds no File, Blob or object URL", () => {
    photos.put("nutrition", file(), jpeg());
    expect(JSON.stringify(INITIAL)).not.toMatch(/blob:|File|Blob/);
  });
});
