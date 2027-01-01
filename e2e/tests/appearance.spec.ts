import type { Locator, Page } from "@playwright/test";
import { coverTones, toneOf } from "../../packages/core/src/cover-tone.ts";
import { createBook, saveCover } from "../catalogue.ts";
import { expect, openAccountMenu, setupAdmin, test } from "../fixtures.ts";

const light = { ground: "rgb(238, 242, 236)", bars: "#eef2ec" };
const dark = { ground: "rgb(11, 19, 16)", bars: "#0b1310" };
const pine = "rgb(15, 53, 41)";

const background = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

/** The colours behind the browser's own bars, on a light and on a dark device. */
const bars = (page: Page) =>
  page
    .locator('meta[name="theme-color"]')
    .evaluateAll((tags) => tags.map((tag) => tag.getAttribute("content")));

test("the device's dark appearance is followed and Light overrides it", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await setupAdmin(page);
  await page.goto("/library");
  await expect.poll(() => background(page)).toBe(dark.ground);
  expect(await bars(page)).toEqual([light.bars, dark.bars]);

  await openAccountMenu(page);
  await page.getByRole("menuitemradio", { name: "Light" }).click();
  await expect.poll(() => background(page)).toBe(light.ground);
  expect(await bars(page)).toEqual([light.bars, light.bars]);

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect.poll(() => background(page)).toBe(light.ground);
  expect(await bars(page)).toEqual([light.bars, light.bars]);

  await openAccountMenu(page);
  await page.getByRole("menuitemradio", { name: "Automatic" }).click();
  await expect.poll(() => background(page)).toBe(dark.ground);
});

test("a dialog's backdrop darkens the page in dark appearance", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await setupAdmin(page);
  await page.goto("/locations");
  await page.getByRole("button", { name: "Add location" }).click();
  await expect(
    page.getByRole("dialog", { name: "Add a location" }),
  ).toBeVisible();
  // The browser may report the colour in any notation (oklab, for one), so a
  // canvas turns it into the sRGB form every browser serialises the same way.
  const backdrop = await page.evaluate(() => {
    const overlay = document.querySelector<HTMLElement>(
      "[data-state='open'].fixed.inset-0",
    );
    if (!overlay) return null;
    const context = document.createElement("canvas").getContext("2d");
    if (!context) return null;
    context.fillStyle = getComputedStyle(overlay).backgroundColor;
    return context.fillStyle;
  });
  // The scrim (#06120d) at 46%: dark in dark appearance, not a light veil.
  const [red, green, blue, alpha] = (backdrop ?? "").match(/[\d.]+/g) ?? [];
  expect(Number(alpha)).toBeCloseTo(0.46);
  expect(Math.max(Number(red), Number(green), Number(blue))).toBeLessThan(60);
});

test("Dark applies on a light device", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await setupAdmin(page);
  await page.goto("/library");
  await openAccountMenu(page);
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect.poll(() => background(page)).toBe(dark.ground);
});

/** How it looks with the pointer elsewhere. */
async function pictureOf(part: Locator) {
  await part.page().mouse.move(0, 0);
  return (await part.screenshot({ animations: "disabled" })).toString("base64");
}

test("Windows contrast mode shows what is chosen", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "only Windows has it");
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto(`/books/${book.id}`);

  const segment = page.getByRole("button", { name: "Abandoned" });
  const idle = await pictureOf(segment);
  await segment.click();
  await expect(segment).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(async () => (await pictureOf(segment)) === idle)
    .toBe(false);

  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("menuitem", { name: "Copy" }).click();
  const chip = page.getByRole("dialog").getByRole("button", {
    name: "Paperback",
  });
  const unpressed = await pictureOf(chip);
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(async () => (await pictureOf(chip)) === unpressed)
    .toBe(false);
});

test("a field's example is as readable as other quiet text", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  const colours = await page.getByRole("searchbox").evaluate((field) => {
    const probe = document.body.appendChild(document.createElement("span"));
    probe.style.color = "var(--color-ink-muted)";
    return [
      getComputedStyle(field, "::placeholder"),
      getComputedStyle(probe),
    ].map(({ color }) => color);
  });
  expect(colours[0]).toBe(colours[1]);
});

/** The colour around the page, as it is at this moment. */
const room = (page: Page) =>
  page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue("--room"),
  );

/** A book with a cover, and the colours that its page gives the room. */
async function bookIn(page: Page, title: string, cover: string) {
  const book = await createBook(page, { title, copy: {} });
  await saveCover(page, book.id, cover);
  const res = await page.request.get(`/api/v1/books/${book.id}`);
  const tone = toneOf((await res.json()).coverUrl);
  if (!tone) throw new Error("the cover has no tone");
  const { deep } = coverTones(tone);
  const channels = [1, 3, 5].map((at) =>
    Number.parseInt(deep.slice(at, at + 2), 16),
  );
  return { ...book, deep, room: `rgb(${channels.join(", ")})` };
}

/** Goes to another address without loading the page anew. */
const move = (page: Page, to: string) =>
  page.evaluate((path) => history.pushState({}, "", path), to);

test("the room takes the colour of the open book", async ({ page }) => {
  await setupAdmin(page);
  const red = await bookIn(page, "Dune", "#c81e1e");
  const plain = await createBook(page, { title: "Emma", copy: {} });
  await page.goto("/library");
  await expect.poll(() => room(page)).toBe(pine);

  await page.getByRole("link", { name: /Dune/ }).click();
  await expect.poll(() => room(page)).toBe(red.room);
  expect(await bars(page)).toEqual([red.deep, red.deep]);

  // The bars stay with the book whatever the appearance.
  await openAccountMenu(page);
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect.poll(() => background(page)).toBe(dark.ground);
  expect(await bars(page)).toEqual([red.deep, red.deep]);

  await move(page, `/books/${plain.id}`);
  await expect.poll(() => room(page)).toBe(pine);
  await move(page, `/books/${red.id}`);
  await expect.poll(() => room(page)).toBe(red.room);

  await move(page, "/loans");
  await expect.poll(() => room(page)).toBe(pine);
  expect(await bars(page)).toEqual([dark.bars, dark.bars]);
});

test("on the way from book to book the room does not turn green", async ({
  page,
}) => {
  await setupAdmin(page);
  const red = await bookIn(page, "Dune", "#c81e1e");
  const blue = await bookIn(page, "Emma", "#1e64c8");
  await page.goto(`/books/${red.id}`);
  await expect.poll(() => room(page)).toBe(red.room);

  const answer = Promise.withResolvers<void>();
  await page.route(`**/api/v1/books/${blue.id}`, async (route) => {
    await answer.promise;
    await route.continue();
  });
  const asked = page.waitForRequest(`**/api/v1/books/${blue.id}`);
  await move(page, `/books/${blue.id}`);
  await asked;
  // Longer than the room takes to change its colour.
  await page.waitForTimeout(700);
  expect(await room(page)).toBe(red.room);

  answer.resolve();
  await expect.poll(() => room(page)).toBe(blue.room);
});

test("an address without a book leaves the room green", async ({ page }) => {
  await setupAdmin(page);
  const red = await bookIn(page, "Dune", "#c81e1e");
  await page.goto(`/books/${red.id}`);
  await expect.poll(() => room(page)).toBe(red.room);
  await move(page, "/books/gone");
  await expect.poll(() => room(page)).toBe(pine);
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`the room fades to its colour (motion: ${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await setupAdmin(page);
    const red = await bookIn(page, "Dune", "#c81e1e");
    await page.goto("/library");
    const seen = page.evaluate(
      () =>
        new Promise<string[]>((resolve) => {
          const root = document.documentElement;
          const colours = new Set<string>();
          const look = () => {
            colours.add(getComputedStyle(root).getPropertyValue("--room"));
            requestAnimationFrame(look);
          };
          look();
          root.addEventListener("transitionend", ({ propertyName }) => {
            if (propertyName === "--room") resolve([...colours]);
          });
        }),
    );
    await move(page, `/books/${red.id}`);
    const colours = await seen;
    expect(colours[0]).toBe(pine);
    expect(colours.length).toBeGreaterThan(5);
  });
}
