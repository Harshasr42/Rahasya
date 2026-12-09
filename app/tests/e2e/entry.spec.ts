// @entry — label-photo capture & review (sample mode: real file handling and previews, no live extraction needed),
// and the search entry. Camera tests live in camera.spec.ts.
import { expect, test, type Page } from "@playwright/test";
import { expectNoOverflow, watchErrors } from "./helpers";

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

type File = { name: string; mimeType: string; buffer: Buffer };
/** Scan Food → "Upload from Gallery" (a real file chooser). */
async function choose(page: Page, file: File) {
  const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Upload from Gallery/ }).click()]);
  await fc.setFiles(file);
}
const photo = (page: Page) => page.getByRole("img", { name: "Your nutrition label photo" });
const extract = (page: Page) => page.getByRole("button", { name: "Extract Nutrition Information" });
const details = (page: Page) => page.getByRole("heading", { name: "Extracted nutrition" });
const jpg = async (page: Page, name = "a.jpg") => ({ name, mimeType: "image/jpeg", buffer: await image(page, "sharp") });
const jpegHeader = (w: number, h: number) => Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, (h >> 8) & 255, h & 255, (w >> 8) & 255, w & 255, 3, 0, 0, 0, 0, 0, 0]);

test.describe("@entry Label photos", () => {
  test("PH-01 choose → preview → nothing sent → Extract → sample result", async ({ page }) => {
    const errors = watchErrors(page);
    const sent: string[] = [];
    page.on("request", (r) => /\/api\/extract/.test(r.url()) && sent.push(r.url()));
    await page.goto("/scan?fixture=clear");
    await expect(extract(page)).toHaveCount(0); // no photo yet
    await choose(page, await jpg(page));
    await expect(photo(page)).toBeVisible();
    await expect(page.getByText("Image looks clear.")).toBeVisible();
    await expect(extract(page)).toBeEnabled();
    expect(sent).toEqual([]);
    await expectNoOverflow(page);
    await extract(page).click();
    await expect(details(page)).toBeVisible();
    expect(sent).toEqual([]); // sample mode never sends the photo
    expect(errors).toEqual([]);
  });

  test("PH-02 a blurry/flat photo only WARNS; extracting it records that the warning was seen", async ({ page }) => {
    await page.goto("/scan?fixture=clear");
    await choose(page, { name: "flat.jpg", mimeType: "image/jpeg", buffer: await image(page, "flat", 900, 900) });
    await expect(page.getByText("Text may be blurry.")).toBeVisible();
    await expect(page.getByText("Image looks clear.")).toHaveCount(0);
    await extract(page).click();
    await expect(details(page)).toBeVisible();
    const state = JSON.parse((await page.evaluate(() => sessionStorage.getItem("rahasya.state.v1"))) ?? "{}") as { entry: { images: { userAcceptedWarnings: boolean }[] } };
    expect(state.entry.images[0].userAcceptedWarnings).toBe(true);
  });

  test.describe("hard rejections: specific message, no photo accepted", () => {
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
        await choose(page, { ...file, buffer: file.buffer });
        await expect(page.getByRole("alert").filter({ hasText: message })).toBeVisible();
        await expect(photo(page)).toHaveCount(0);
        await expect(extract(page)).toHaveCount(0);
      });
    }
  });

  test("PH-04 a refused file never replaces the photo already captured", async ({ page }) => {
    await page.goto("/scan?fixture=clear");
    await choose(page, await jpg(page));
    const before = await photo(page).getAttribute("src");
    await page.locator("input[type=file]:not([capture])").setInputFiles({ name: "x.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not an image at all, sorry") });
    await expect(page.getByRole("alert").filter({ hasText: /can’t be opened/ })).toBeVisible();
    expect(await photo(page).getAttribute("src")).toBe(before);
  });

  test("PH-05 Retake returns to Scan Food; the same file can be chosen again", async ({ page }) => {
    await page.goto("/scan?fixture=clear");
    const file = await jpg(page, "same.jpg");
    await choose(page, file);
    const first = await photo(page).getAttribute("src");
    await page.getByRole("button", { name: "Retake Photo" }).click();
    await expect(photo(page)).toHaveCount(0);
    await choose(page, file);
    await expect.poll(() => photo(page).getAttribute("src")).not.toBe(first);
  });

  test("PH-06 Rotate and Crop replace the preview; the gallery input has no capture attribute", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/scan?fixture=clear");
    await expect(page.locator("input[type=file]:not([capture])")).toHaveCount(1);
    await expect(page.locator("input[type=file][capture=environment]")).toHaveCount(1);
    await choose(page, { name: "wide.jpg", mimeType: "image/jpeg", buffer: await image(page, "sharp", 1600, 1200) });
    const first = await photo(page).getAttribute("src");
    await page.getByRole("button", { name: "Rotate" }).click();
    await expect.poll(() => photo(page).getAttribute("src")).not.toBe(first);
    expect(await photo(page).evaluate((i: HTMLImageElement) => i.naturalHeight > i.naturalWidth)).toBe(true);
    const turned = await photo(page).getAttribute("src");
    await page.getByRole("button", { name: "Crop" }).click();
    await page.getByRole("button", { name: "Apply crop" }).click();
    await expect.poll(() => photo(page).getAttribute("src")).not.toBe(turned);
    await page.getByRole("button", { name: "Zoom", exact: true }).click();
    await expect(page.getByRole("button", { name: "Zoom 1.5×" })).toHaveAttribute("aria-pressed", "true");
    expect(errors).toEqual([]);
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
    await choose(page, await jpg(page));
    await expect(photo(page)).toBeVisible();
    await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Home" }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __revoked: number }).__revoked)).toBeGreaterThanOrEqual(1);
  });

  test("PH-08 the photo is never written to browser storage", async ({ page }) => {
    await page.goto("/scan?fixture=clear");
    await choose(page, await jpg(page));
    await expect(photo(page)).toBeVisible();
    await extract(page).click();
    await expect(details(page)).toBeVisible();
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
