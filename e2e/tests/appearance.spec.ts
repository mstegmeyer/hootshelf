import type { Locator, Page } from "@playwright/test";
import { buildEpub } from "../../apps/server/src/test/epub.ts";
import { coverTones, toneOf } from "../../packages/core/src/cover-tone.ts";
import { addFile, createBook, saveCover } from "../catalogue.ts";
import { edges, expectEdges } from "../edges.ts";
import { expect, openAccountMenu, setupAdmin, test } from "../fixtures.ts";
import { setStatus } from "../reading.ts";

const light = { ground: "rgb(238, 242, 236)", surface: "rgb(255, 255, 255)" };
const dark = { ground: "rgb(11, 19, 16)", surface: "rgb(18, 28, 24)" };
const pine = "rgb(15, 53, 41)";

/** The colour of the page beside the menu. */
const background = (page: Page) =>
  page
    .getByRole("main")
    .evaluate((main) => getComputedStyle(main).backgroundColor);

const isWide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 768;

/** The head of a book's page is the room's colour, also at a phone's top. */
async function expectBookEdges(page: Page, room: string, surface: string) {
  if (isWide(page)) return expectEdges(page, room);
  const rest = { bottom: surface, bars: surface, beyond: surface };
  await expect.poll(() => edges(page)).toEqual({ top: room, ...rest });
}

test("the device's dark appearance is followed and Light overrides it", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await setupAdmin(page);
  await page.goto("/library");
  await expect.poll(() => background(page)).toBe(dark.surface);

  await openAccountMenu(page);
  await page.getByRole("menuitemradio", { name: "Light" }).click();
  await expect.poll(() => background(page)).toBe(light.surface);

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect.poll(() => background(page)).toBe(light.surface);

  await openAccountMenu(page);
  await page.getByRole("menuitemradio", { name: "Automatic" }).click();
  await expect.poll(() => background(page)).toBe(dark.surface);
});

test("a dialog's backdrop darkens the page in dark appearance", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await setupAdmin(page);
  await page.goto("/people");
  await page.getByRole("button", { name: "Lend a book" }).click();
  await expect(page.getByRole("dialog", { name: "Which book?" })).toBeVisible();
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
  await expect.poll(() => background(page)).toBe(dark.surface);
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
  await createBook(page, { title: "Emma", copy: {} });
  await setStatus(page.request, book.id, "reading");
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/library");
  const segment = page.getByRole("button", { name: "List", exact: true });
  const idle = await pictureOf(segment);
  await segment.click();
  await expect(segment).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(async () => (await pictureOf(segment)) === idle)
    .toBe(false);

  await page.getByRole("button", { name: "Filter", exact: true }).click();
  const chip = page.getByRole("button", { name: "Reading", exact: true });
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
  await page.goto("/people");
  await page.getByRole("button", { name: "Lend a book" }).click();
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
  return { ...book, room: `rgb(${channels.join(", ")})` };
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

  // It stays with the book whatever the appearance.
  await openAccountMenu(page);
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect.poll(() => background(page)).toBe(dark.surface);
  expect(await room(page)).toBe(red.room);

  await move(page, `/books/${plain.id}`);
  await expect.poll(() => room(page)).toBe(pine);
  await move(page, `/books/${red.id}`);
  await expect.poll(() => room(page)).toBe(red.room);

  await move(page, "/people");
  await expect.poll(() => room(page)).toBe(pine);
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
    // At least one between the first and the last; a slow machine draws few.
    expect(colours.length).toBeGreaterThan(2);
  });
}

// The browser's own bars, and what shows where one scrolls past the end of a
// page, go on in the colour that stands at the edge of the window.
for (const width of [600, 1100]) {
  test.describe(`beyond a window of ${width} px`, () => {
    test.use({ viewport: { width, height: 700 } });

    const choose = async (page: Page, choice: string) => {
      await openAccountMenu(page);
      await page.getByRole("menuitemradio", { name: choice }).click();
      await expect(page.getByRole("menu")).toBeHidden();
    };

    for (const device of ["light", "dark"] as const) {
      test(`the page or its frame goes on, on a ${device} device`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: device });
        await setupAdmin(page);
        const red = await bookIn(page, "Dune", "#c81e1e");
        for (const [choice, { surface }] of [
          ["Light", light],
          ["Dark", dark],
          ["Automatic", device === "dark" ? dark : light],
        ] as const) {
          await page.goto("/people");
          await choose(page, choice);
          expect(await background(page)).toBe(surface);
          await expectEdges(page, isWide(page) ? pine : surface);

          await move(page, `/books/${red.id}`);
          await expect.poll(() => room(page)).toBe(red.room);
          await expectBookEdges(page, red.room, surface);
          await page.reload();
          await expect.poll(() => room(page)).toBe(red.room);
          await expectBookEdges(page, red.room, surface);
        }
      });
    }

    test("the ground goes on where there is no menu", async ({ page }) => {
      await setupAdmin(page);
      const shared = await page.request.post("/api/v1/reading/wishlist-link", {
        data: {},
      });
      const { token } = await shared.json();
      await page.goto("/people");
      await choose(page, "Dark");
      await move(page, `/wish/${token}`);
      await expect(page.getByRole("heading", { name: /Mara/ })).toBeVisible();
      await expectEdges(page, dark.ground);

      await page.context().clearCookies();
      await page.goto("/login");
      await expect(page.getByLabel("Email")).toBeVisible();
      await expectEdges(page, dark.ground);
      await page.evaluate(() => localStorage.clear());
      await page.reload();
      await expect(page.getByLabel("Email")).toBeVisible();
      await expectEdges(page, light.ground);
    });

    test("the ground goes on until the app is there", async ({ page }) => {
      await setupAdmin(page);
      await page.goto("/people");
      await choose(page, "Dark");
      await page.route("**/assets/*.js", (route) => route.abort());
      await page.reload();
      await expect(page.locator("#root")).toBeEmpty();
      await expectEdges(page, dark.ground);
    });

    test("the reader's bars go on in their colour", async ({ page }) => {
      await setupAdmin(page);
      const book = await createBook(page, { title: "Emma", copy: {} });
      const { files } = await addFile(page, book.id, {
        name: "emma.epub",
        mimeType: "application/epub+zip",
        buffer: Buffer.from(
          buildEpub({
            title: "Emma",
            authors: ["Jane Austen"],
            chapters: [
              { href: "one.xhtml", title: "One", body: "<h1>One</h1>" },
            ],
          }),
        ),
      });
      await page.goto("/people");
      await move(page, `/read/${files[0]?.id}`);
      const seen = new Set<string>();
      for (const theme of ["Sepia", "Dark", "Light"]) {
        await page.getByRole("button", { name: "Text and theme" }).click();
        const sheet = page.getByRole("dialog", { name: "Text and theme" });
        await sheet.getByRole("button", { name: theme, exact: true }).click();
        await sheet.getByRole("button", { name: "Close" }).click();
        await expect(sheet).toBeHidden();
        const colour = await page
          .getByRole("banner")
          .evaluate((bar) => getComputedStyle(bar).backgroundColor);
        await expectEdges(page, colour);
        seen.add(colour);
      }
      expect(seen.size).toBe(3);

      await move(page, "/people");
      await expectEdges(page, isWide(page) ? pine : light.surface);
    });
  });
}
