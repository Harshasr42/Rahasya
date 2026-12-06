// @entry — label-photo capture & review (sample mode: real file handling and previews, no live extraction needed),
// and the search entry. Camera tests live in camera.spec.ts.
import { expect, test, type Page } from "@playwright/test";
import { expectNoOverflow, watchErrors } from "./helpers";

type Slot = "Nutrition information panel" | "Front of the pack" | "Ingredients & allergens";

async function image(page: Page, kind: "sharp" | "flat", w = 1000, h = 800): Promise<Buffer> {
  const b64 = await page.evaluate(
    ([kind, w, h]) => {
      const c = document.createElement("canvas");
      c.width = w as number;
      c.height = h as number;
      const ctx = c.getContext("2d")!;
      if (kind === "flat") {
        ctx.fillStyle = "#808080";
        ctx.fillRect(0, 0, c.width, c.height);
      } else {
        const d = ctx.createImageData(c.width, c.height);
        for (let i = 0; i < d.data.length; i += 4) {
          const v = 40 + Math.floor(Math.random() * 170); // mid-range noise: sharp, not dark, no glare
          d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
          d.data[i + 3] = 255;
        }
        ctx.putImageData(d, 0, 0);
      }
      return c.toDataURL("image/jpeg", 0.9).split(",")[1];
    },
    [kind, w, h] as const,
  );
  return Buffer.from(b64, "base64");
}

const slot = (page: Page, name: Slot) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { name }) });
async function choose(page: Page, name: Slot, how: "Choose from gallery" | "Take photo" | "Choose another" | "Retake", file: { name: string; mimeType: string; buffer: Buffer }) {
  const [fc] = await Promise.all([page.waitForEvent("filechooser"), slot(page, name).getByRole("button", { name: how }).click()]);
  await fc.setFiles(file);
}
const jpegHeader = (w: number, h: number) => Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, (h >> 8) & 255, h & 255, (w >> 8) & 255, w & 255, 3, 0, 0, 0, 0, 0, 0]);
const NUT: Slot = "Nutrition information panel";
const useBtn = (page: Page) => page.getByRole("button", { name: "Use these photos" });

test.describe("@entry Label photos", () => {
  test("PH-01 choose → preview → nothing sent → Use these photos → sample result", async ({ page }) => {
    const errors = watchErrors(page);
    const sent: string[] = [];
    page.on("request", (r) => /\/api\/extract/.test(r.url()) && sent.push(r.url()));
    await page.goto("/scan?fixture=clear");
    await expect(useBtn(page)).toBeDisabled(); // nutrition photo missing
    await choose(page, NUT, "Choose from gallery", { name: "nut.jpg", mimeType: "image/jpeg", buffer: await image(page, "sharp") });
    await expect(slot(page, NUT).getByRole("img", { name: /Your photo/ })).toBeVisible();
    await expect(slot(page, NUT).getByText("Photo ready")).toBeVisible();
    await expect(useBtn(page)).toBeEnabled();
    expect(sent).toEqual([]);
    await expectNoOverflow(page);
    await useBtn(page).click();
    await expect(page.getByRole("heading", { name: "Nutrition information" })).toBeVisible();
    expect(sent).toEqual([]); // sample mode never sends the photo
    expect(errors).toEqual([]);
  });

  test("PH-02 a blurry/flat photo only WARNS: Retake or Use anyway; Use is blocked until decided", async ({ page }) => {
    await page.goto("/scan?fixture=clear");
    await choose(page, NUT, "Choose from gallery", { name: "flat.jpg", mimeType: "image/jpeg", buffer: await image(page, "flat", 900, 900) });
    const s = slot(page, NUT);
    await expect(s.getByText("This photo may be hard to read:")).toBeVisible();
    await expect(s.getByRole("button", { name: "Retake" })).toBeVisible();
    await expect(useBtn(page)).toBeDisabled();
    await s.getByRole("button", { name: "Use anyway" }).click();
    await expect(s.getByText("Using this photo anyway")).toBeVisible();
    await expect(useBtn(page)).toBeEnabled();
  });

  test.describe("hard rejections: specific message, nothing enters the slot", () => {
    const cases = [
      ["not an image", { name: "notes.jpg", mimeType: "image/jpeg", buffer: Buffer.from("hello, definitely not a photograph, just some words") }, /photo format can’t be opened/],
      ["empty file", { name: "empty.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(0) }, /file is empty/],
      ["a 48 MP photo", { name: "huge.jpg", mimeType: "image/jpeg", buffer: jpegHeader(8000, 6000) }, /too large to process on this phone/],
      ["over 25 MB", { name: "big.jpg", mimeType: "image/jpeg", buffer: Buffer.concat([jpegHeader(1000, 800), Buffer.alloc(26 * 1024 * 1024)]) }, /too large/],
      ["a damaged JPEG", { name: "bad.jpg", mimeType: "image/jpeg", buffer: Buffer.from([0xff, 0xd8, 0xff, 0x00, 0, 0, 0, 0, 0, 0, 0, 0]) }, /may be damaged/],
    ] as const;
    for (const [name, file, message] of cases) {
      test(`PH-03 ${name}`, async ({ page }) => {
        await page.goto("/scan?fixture=clear");
        await choose(page, NUT, "Choose from gallery", { ...file, buffer: file.buffer });
        await expect(slot(page, NUT).getByRole("alert").filter({ hasText: message })).toBeVisible();
        await expect(slot(page, NUT).getByRole("img")).toHaveCount(0);
        await expect(useBtn(page)).toBeDisabled();
      });
    }
  });

  test("PH-04 a refused file never replaces the photo already in the slot", async ({ page }) => {
    await page.goto("/scan?fixture=clear");
    await choose(page, NUT, "Choose from gallery", { name: "a.jpg", mimeType: "image/jpeg", buffer: await image(page, "sharp") });
    const img = slot(page, NUT).getByRole("img");
    const before = await img.getAttribute("src");
    await choose(page, NUT, "Choose another", { name: "x.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not an image at all, sorry") });
    await expect(slot(page, NUT).getByRole("alert").filter({ hasText: /can’t be opened/ })).toBeVisible();
    expect(await img.getAttribute("src")).toBe(before);
  });

  test("PH-05 choosing the same file twice works; Retake replaces the preview; Remove empties the slot", async ({ page }) => {
    await page.goto("/scan?fixture=clear");
    const file = { name: "same.jpg", mimeType: "image/jpeg", buffer: await image(page, "sharp") };
    await choose(page, NUT, "Choose from gallery", file);
    const img = slot(page, NUT).getByRole("img");
    const first = await img.getAttribute("src");
    await choose(page, NUT, "Choose another", file); // the very same file again
    await expect.poll(() => img.getAttribute("src")).not.toBe(first);
    const second = await img.getAttribute("src");
    await choose(page, NUT, "Retake", { name: "again.jpg", mimeType: "image/jpeg", buffer: await image(page, "sharp") });
    await expect.poll(() => img.getAttribute("src")).not.toBe(second);
    await slot(page, NUT).getByRole("button", { name: "Remove" }).click();
    await expect(img).toHaveCount(0);
    await expect(useBtn(page)).toBeDisabled();
  });

  test("PH-06 all three guided photos can be added; the gallery input has no capture attribute", async ({ page }) => {
    await page.goto("/scan?fixture=clear");
    for (const name of [NUT, "Front of the pack", "Ingredients & allergens"] as Slot[])
      await choose(page, name, "Choose from gallery", { name: "p.jpg", mimeType: "image/jpeg", buffer: await image(page, "sharp") });
    for (const name of [NUT, "Front of the pack", "Ingredients & allergens"] as Slot[]) await expect(slot(page, name).getByRole("img")).toBeVisible();
    await expect(page.locator('input[type=file]:not([capture])')).toHaveCount(1);
    await expect(page.locator('input[type=file][capture=environment]')).toHaveCount(1);
  });

  test("PH-07 leaving the screen releases every preview URL", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __revoked: number };
      w.__revoked = 0;
      const r = URL.revokeObjectURL.bind(URL);
      URL.revokeObjectURL = (u: string) => {
        w.__revoked++;
        r(u);
      };
    });
    await page.goto("/scan?fixture=clear");
    await choose(page, NUT, "Choose from gallery", { name: "a.jpg", mimeType: "image/jpeg", buffer: await image(page, "sharp") });
    await expect(slot(page, NUT).getByRole("img")).toBeVisible();
    await page.getByRole("link", { name: /back|Scan/i }).first().click(); // client-side navigation away
    await expect.poll(() => page.evaluate(() => (window as unknown as { __revoked: number }).__revoked)).toBeGreaterThanOrEqual(1);
  });

  test("PH-08 the photo is never written to browser storage", async ({ page }) => {
    await page.goto("/scan?fixture=clear");
    await choose(page, NUT, "Choose from gallery", { name: "a.jpg", mimeType: "image/jpeg", buffer: await image(page, "sharp") });
    await expect(slot(page, NUT).getByRole("img")).toBeVisible();
    await useBtn(page).click();
    await expect(page.getByRole("heading", { name: "Nutrition information" })).toBeVisible();
    const stored = await page.evaluate(() => JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage }));
    expect(stored).not.toMatch(/blob:|\/9j\/|data:image/);
    const state = JSON.parse((await page.evaluate(() => sessionStorage.getItem("rahasya.state.v1"))) ?? "{}") as { entry: { method: string; images: { slot: string; localRef: string }[] } };
    expect(state.entry.method).toBe("photo"); // the entry (metadata only) is recorded
    expect(state.entry.images[0].slot).toBe("nutrition");
  });
});

// ───────────────────────────── search ─────────────────────────────
import { SAMPLE_CATALOGUE } from "../../src/fixtures";

const A = { ...SAMPLE_CATALOGUE[0], name: "Alpha biscuit", brand: "Acme", variant: "Original 100 g" };
const B = { ...SAMPLE_CATALOGUE[1], name: "Bravo biscuit", brand: "Bravo", variant: "Oats 100 g" };
const field = (page: Page) => page.getByRole("searchbox");

/** Stub /api/products/search; `handler` sees the query and answers (or delays). Returns the list of queries seen. */
async function stubSearch(page: Page, handler: (q: string, n: number) => Promise<{ status?: number; body: unknown } | "hang">) {
  const seen: string[] = [];
  await page.route("**/api/products/search**", async (route) => {
    const q = new URL(route.request().url()).searchParams.get("q") ?? "";
    seen.push(q);
    const r = await handler(q, seen.length);
    if (r === "hang") return; // never answers
    await route.fulfill({ status: r.status ?? 200, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  return seen;
}

test.describe("@entry Search", () => {
  test("SE-01 empty, whitespace and 1-character queries send nothing", async ({ page }) => {
    const seen = await stubSearch(page, async () => ({ body: { products: [A], hasMore: false } }));
    await page.goto("/search");
    await field(page).fill("   ");
    await field(page).fill("b");
    await expect(page.getByText("Type at least 2 characters.")).toBeVisible();
    await page.waitForTimeout(600);
    expect(seen).toEqual([]);
  });

  test("SE-02 typing quickly sends ONE request, for the final query (trimmed, spaces collapsed)", async ({ page }) => {
    const seen = await stubSearch(page, async () => ({ body: { products: [A], hasMore: false } }));
    await page.goto("/search");
    await field(page).pressSequentially("  alp   ha ", { delay: 40 });
    await expect(page.getByText("Alpha biscuit")).toBeVisible();
    expect(seen).toEqual(["alp ha"]);
  });

  test("SE-03 pick a result → Quick View; the entry records the query and the chosen catalogue id", async ({ page }) => {
    await stubSearch(page, async () => ({ body: { products: [A, B], hasMore: false } }));
    await page.goto("/search");
    await field(page).fill("biscuit");
    await page.getByRole("button", { name: /Alpha biscuit/ }).click();
    await expect(page).toHaveURL(/\/product$/);
    const state = JSON.parse((await page.evaluate(() => sessionStorage.getItem("rahasya.state.v1"))) ?? "{}") as { entry: { method: string; query: string; selectedCatalogueId: string; resultCount: number; hasMore: boolean } };
    expect(state.entry).toMatchObject({ method: "search", query: "biscuit", selectedCatalogueId: A.id, resultCount: 2, hasMore: false });
  });

  test("SE-04 no results → honest message and the other two ways in", async ({ page }) => {
    await stubSearch(page, async () => ({ body: { products: [], hasMore: false } }));
    await page.goto("/search");
    await field(page).fill("zzzz");
    await expect(page.getByText(/Not in RAHASYA’s checked catalogue yet/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Scan barcode" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Photograph nutrition label" })).toBeVisible();
  });

  test("SE-05 a failing server → plain message → Try again → results", async ({ page }) => {
    await stubSearch(page, async (_q, n) => (n === 1 ? { status: 500, body: { error: { code: "db_error", message: "x" } } } : { body: { products: [A], hasMore: false } }));
    await page.goto("/search");
    await field(page).fill("alpha");
    await expect(page.getByText("Search isn’t available right now.")).toBeVisible();
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("Alpha biscuit")).toBeVisible();
  });

  test("SE-06 catalogue not configured → its own message, no pointless retry", async ({ page }) => {
    await stubSearch(page, async () => ({ status: 503, body: { error: { code: "not_configured", message: "x" } } }));
    await page.goto("/search");
    await field(page).fill("alpha");
    await expect(page.getByText(/Search isn’t set up on this device yet/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
  });

  test("SE-07 a hanging server times out with a retryable message", async ({ page }) => {
    test.setTimeout(30_000);
    await stubSearch(page, async () => "hang");
    await page.goto("/search");
    await field(page).fill("alpha");
    await expect(page.getByText("The search is taking too long. Check your connection and try again.")).toBeVisible({ timeout: 12_000 });
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  });

  test("SE-08 a slow answer to an OLD query never shows under the new one", async ({ page }) => {
    await stubSearch(page, async (q) => {
      if (q === "alpha") await new Promise((r) => setTimeout(r, 1500));
      return { body: { products: [q === "alpha" ? A : B], hasMore: false } };
    });
    await page.goto("/search");
    await field(page).fill("alpha");
    await page.waitForTimeout(450); // request for "alpha" is in flight
    await field(page).fill("bravo");
    await expect(page.getByText("Bravo biscuit")).toBeVisible();
    await page.waitForTimeout(1800);
    await expect(page.getByText("Alpha biscuit")).toHaveCount(0);
  });

  test("SE-09 Clear empties the field and the results and returns focus to the field", async ({ page }) => {
    await stubSearch(page, async () => ({ body: { products: [A], hasMore: false } }));
    await page.goto("/search");
    await field(page).fill("alpha");
    await expect(page.getByText("Alpha biscuit")).toBeVisible();
    await page.getByRole("button", { name: "Clear search" }).click();
    await expect(field(page)).toHaveValue("");
    await expect(field(page)).toBeFocused();
    await expect(page.getByText("Alpha biscuit")).toHaveCount(0);
  });

  test("SE-10 'more products match' appears only when the server says so", async ({ page }) => {
    let more = false;
    await stubSearch(page, async () => ({ body: { products: [A], hasMore: more } }));
    await page.goto("/search");
    await field(page).fill("alpha");
    await expect(page.getByText("Alpha biscuit")).toBeVisible();
    await expect(page.getByText(/More products match/)).toHaveCount(0);
    more = true;
    await field(page).fill("alpha b");
    await expect(page.getByText(/More products match/)).toBeVisible();
  });

  test("SE-11 offline → plain message; back online → Try again works", async ({ page, context }) => {
    await stubSearch(page, async () => ({ body: { products: [A], hasMore: false } }));
    await page.goto("/search");
    await context.setOffline(true);
    await field(page).fill("alpha");
    await expect(page.getByText(/offline|no internet|connection/i).first()).toBeVisible();
    await context.setOffline(false);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("Alpha biscuit")).toBeVisible();
  });

  test("SE-12 keyboard: ArrowDown from the field reaches the first result; Enter opens it", async ({ page }) => {
    await stubSearch(page, async () => ({ body: { products: [A, B], hasMore: false } }));
    await page.goto("/search");
    await field(page).fill("biscuit");
    await expect(page.getByText("Alpha biscuit")).toBeVisible();
    await field(page).press("ArrowDown");
    await expect(page.getByRole("button", { name: /Alpha biscuit/ })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("button", { name: /Bravo biscuit/ })).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/product$/);
  });
});
