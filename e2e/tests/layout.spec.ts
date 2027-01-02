import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { buildEpub } from "../../apps/server/src/test/epub.ts";
import { createBook, importAudiobook } from "../catalogue.ts";
import {
  admin,
  createMember,
  expect,
  setLanguage,
  setupAdmin,
  test,
} from "../fixtures.ts";
import { createContact, daysAgo, lendCopy, returnLoan } from "../loans.ts";
import { finishBook, signIn, today } from "../reading.ts";
import { dismissToast, toasts } from "../toast.ts";

test("the bottom bar replaces the rail at phone size", async ({
  page,
  isMobile,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  const nav = page.getByRole("navigation", { name: "Main" });
  const addBook = nav.getByRole("link", { name: "Add book" });
  const entry = (name: string) => nav.getByRole("link", { name, exact: true });
  const account = nav.getByRole("button", { name: /^Account: / });
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const bar = await nav.boundingBox();

  await expect(entry("Library")).toHaveAttribute("aria-current", "page");
  if (isMobile) {
    // A card that floats 10 px from the edges.
    expect(bar).toMatchObject({ x: 10, width: width - 20 });
    expect((bar?.y ?? 0) + (bar?.height ?? 0)).toBe(height - 10);
    for (const name of ["Library", "Reading", "Loans", "Statistics"])
      expect((await entry(name).boundingBox())?.height).toBe(52);
    expect(await addBook.boundingBox()).toMatchObject({
      width: 52,
      height: 52,
    });
    await expect(nav.getByRole("link")).toHaveCount(5);
    await expect(nav.getByText("Add book")).toHaveCount(0);
    await expect(account).toHaveCount(0);
  } else {
    expect(bar).toMatchObject({ x: 0, y: 0, width: 244, height });
    expect((await entry("Locations").boundingBox())?.height).toBe(44);
    await expect(nav.getByText("Add book")).toBeVisible();
    await expect(account).toContainText(admin.name);
    const main = await page.getByRole("main").boundingBox();
    expect(main).toMatchObject({ x: 244, width: width - 244 - 10 });
  }

  await entry("Loans").click();
  await expect(entry("Loans")).toHaveAttribute("aria-current", "page");
  await expect(entry("Library")).not.toHaveAttribute("aria-current");
  await page.goto("/settings");
  await expect(nav.locator("[aria-current]")).toHaveCount(0);

  await addBook.click();
  await expect(page.getByRole("dialog", { name: "Add a book" })).toBeVisible();
});

test("Windows contrast mode shows the current entry of the menu", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "only Windows has it");
  await setupAdmin(page);
  await page.emulateMedia({ forcedColors: "active" });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/library");
    const loans = page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Loans" });
    const picture = async () => {
      await page.mouse.move(700, 300);
      const taken = await loans.screenshot({ animations: "disabled" });
      return taken.toString("base64");
    };
    const idle = await picture();
    await loans.click();
    await expect(loans).toHaveAttribute("aria-current", "page");
    await expect.poll(async () => (await picture()) === idle).toBe(false);
  }
});

test("the edges around the page's sheet take no click and are not printed", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "on phones the page fills the window");
  await setupAdmin(page);
  for (let i = 10; i < 40; i++) {
    await createBook(page, { title: `Book ${i}`, copy: {} });
  }
  await page.goto("/library");
  await expect(page.getByRole("link", { name: /Book 39/ })).toBeVisible();
  await page.evaluate(() => scrollTo(0, 300));
  const at = (y: number) =>
    page.evaluate(
      (y) => Boolean(document.elementFromPoint(700, y)?.closest("main")),
      y,
    );
  expect([await at(5), await at(300), await at(715)]).toEqual([
    true,
    true,
    true,
  ]);

  await page.getByRole("button", { name: "Select", exact: true }).click();
  const bar = page.getByRole("region", { name: "Selected books" });
  await expect(bar).toBeVisible();

  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
  await expect(bar).toBeHidden();
  expect((await page.getByRole("main").boundingBox())?.x).toBe(0);
});

// The browser drops a click whose press and release miss each other because
// the control moved in between.
for (const { path, late, role, name, subtitle } of [
  {
    path: "/library",
    late: "**/api/v1/books/summary",
    role: "searchbox",
    name: "Bibliothek durchsuchen",
    subtitle: "1 Buch, 1 davon verliehen",
  },
  {
    path: "/loans",
    late: "**/api/v1/loans/*",
    role: "button",
    name: "Buch verleihen",
    // Two lines on the phone.
    subtitle: "1 Buch verliehen · 0 von anderen geliehen",
  },
] as const) {
  test(`the subtitle of ${path} does not move the header's controls when it comes in`, async ({
    page,
  }) => {
    await setupAdmin(page);
    await setLanguage(page, "de");
    const book = await createBook(page, { title: "Dune", copy: {} });
    await lendCopy(page, book.copies[0]?.id ?? "", { name: "Sophie" });
    const answer = Promise.withResolvers<void>();
    await page.route(late, async (route) => {
      await answer.promise;
      await route.continue();
    });

    await page.goto(path);
    const control = page.getByRole(role, { name });
    await expect(control).toBeVisible();
    await expect(page.getByText(subtitle)).toBeHidden();
    const before = await control.boundingBox();

    answer.resolve();
    await expect(page.getByText(subtitle)).toBeVisible();
    expect(await control.boundingBox()).toEqual(before);
  });
}

// Hanken Grotesk has no tabular figures to switch on: its usual ones have to
// share one width, or a running time and a column of numbers would dance.
test("the small text is in Hanken Grotesk, with figures of one width", async ({
  page,
}) => {
  await page.goto("/setup");
  await expect(page.locator("body")).toHaveCSS(
    "font-family",
    /^"?Hanken Grotesk Variable"?,/,
  );
  const { loaded, widths } = await page.evaluate(async () => {
    const weights = [400, 500, 600];
    const faces = await Promise.all(
      weights.map((weight) =>
        document.fonts.load(`${weight} 100px Hanken Grotesk Variable`),
      ),
    );
    const figure = document.body.appendChild(document.createElement("span"));
    figure.style.position = "absolute";
    figure.style.fontSize = "100px";
    const widthOf = (text: string, weight: number) => {
      figure.style.fontWeight = String(weight);
      figure.textContent = text;
      return figure.getBoundingClientRect().width.toFixed(1);
    };
    return {
      loaded: faces.every((face) => face.length > 0),
      widths: weights.map(
        (weight) =>
          new Set([..."0123456789"].map((text) => widthOf(text, weight))).size,
      ),
    };
  });
  expect(loaded).toBe(true);
  expect(widths).toEqual([1, 1, 1]);
});

// Hanken Grotesk has a few Greek letters, such as π. Used for those alone, it
// would set one name in two fonts.
test("a Greek or Cyrillic name is in the system's font as a whole", async ({
  page,
}) => {
  await page.goto("/setup");
  const names = ["Παπαδόπουλος", "Δημήτρης", "Ωμέγα", "Щербакова"];
  const widthsIn = (fontFamily: string) =>
    page.evaluate(
      async ({ names, fontFamily }) => {
        await document.fonts.load(
          "100px Hanken Grotesk Variable",
          names.join(""),
        );
        const name = document.body.appendChild(document.createElement("span"));
        name.style.position = "absolute";
        name.style.fontSize = "100px";
        name.style.fontFamily = fontFamily;
        return names.map((text) => {
          name.textContent = text;
          return `${text} ${name.getBoundingClientRect().width.toFixed(1)}`;
        });
      },
      { names, fontFamily },
    );
  expect(await widthsIn("inherit")).toEqual(
    await widthsIn("system-ui, sans-serif"),
  );
});

const edgesOf = (locator: Locator) =>
  locator.evaluate((element) => {
    const { top, bottom } = element.getBoundingClientRect();
    return { top, bottom };
  });

for (const { width, text } of [
  { width: 390, text: 100 },
  { width: 1280, text: 100 },
  { width: 390, text: 150 },
  { width: 1280, text: 150 },
]) {
  test.describe(`at the bottom of the window, ${width} px wide, with text at ${text} %`, () => {
    test.use({ viewport: { width, height: 800 } });

    test("the page's end, a message and the selection bar keep clear of the player and each other", async ({
      page,
      audiobookDir,
    }) => {
      await page.addInitScript((text) => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(`:root { font-size: ${text}% }`);
        document.adoptedStyleSheets.push(sheet);
      }, text);
      await setupAdmin(page);
      const book = await importAudiobook(page, audiobookDir, "Two Files", [
        "01 one.mp3",
        "02 two.mp3",
      ]);
      for (let i = 10; i < 26; i++) {
        await createBook(page, { title: `Book ${i}`, copy: {} });
      }
      await page.goto(`/books/${book.id}`);
      await page.getByRole("button", { name: "Listen", exact: true }).click();
      const player = page.getByRole("region", { name: "Audiobook player" });
      const looking = player.getByRole("button", { name: "Just looking" });
      await expect(looking).toBeVisible();
      // At its end the player would grow while it is being measured.
      await player.getByRole("button", { name: "Pause" }).click();
      await page
        .getByRole("navigation", { name: "Main" })
        .getByRole("link", { name: "Library", exact: true })
        .click();

      const bar = page.getByRole("region", { name: "Selected books" });
      const message = toasts(page).getByRole("listitem");
      const select = page.getByRole("button", { name: "Select", exact: true });
      const remove = async (title: string) => {
        await select.click();
        await page.getByRole("checkbox", { name: title }).check();
        await bar.getByRole("button", { name: "Remove" }).click();
        await expect(
          message.getByRole("button", { name: "Undo" }),
        ).toBeVisible();
      };
      const last = page.getByRole("link", { name: /Two Files/ });
      // The page gets its room a frame after the message is there.
      const expectClear = () =>
        expect(async () => {
          await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
          const end = await edgesOf(last);
          const said = await edgesOf(message);
          expect(end.bottom).toBeGreaterThan(0);
          expect(end.bottom).toBeLessThan(said.top);
          expect(said.bottom).toBeLessThan((await edgesOf(player)).top);
        }).toPass({ timeout: 3000 });

      await remove("Book 10");
      await expectClear();

      await looking.click();
      await expect(looking).toBeHidden();
      await remove("Book 11");
      await expectClear();

      await select.click();
      const { top, bottom } = await edgesOf(bar);
      expect((await edgesOf(message)).bottom).toBeLessThan(top);
      const above = (await edgesOf(player)).top;
      expect(bottom).toBeLessThan(above);

      // The player gives its room back.
      await page.getByRole("button", { name: "Done", exact: true }).click();
      if (width < 768)
        await player
          .getByRole("button", { name: "Show the player controls" })
          .click();
      await page.getByRole("button", { name: "Close the player" }).click();
      await expect(player).toBeHidden();
      await select.click();
      expect((await edgesOf(bar)).bottom).toBeGreaterThan(above);
    });
  });
}

test("the page's end stays where it is when a message leaves", async ({
  page,
}) => {
  await setupAdmin(page);
  for (let i = 10; i < 40; i++) {
    await createBook(page, { title: `Book ${i}`, copy: {} });
  }
  await page.goto("/library");
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("checkbox", { name: "Book 39" }).check();
  await page
    .getByRole("region", { name: "Selected books" })
    .getByRole("button", { name: "Remove" })
    .click();
  await expect(
    toasts(page).getByRole("button", { name: "Undo" }),
  ).toBeVisible();
  const last = page.getByRole("link", { name: /Book 10/ });
  const toTheEnd = () =>
    page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await toTheEnd();
  const { bottom } = await edgesOf(last);

  await dismissToast(page);
  expect((await edgesOf(last)).bottom).toBe(bottom);
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        addEventListener("scroll", resolve, { once: true });
        scrollBy(0, -200);
      }),
  );
  await toTheEnd();
  expect((await edgesOf(last)).bottom).toBeGreaterThan(bottom);
});

test("the player scrolls where the window is lower than it", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, "Two Files", [
    "01 one.mp3",
    "02 two.mp3",
  ]);
  await page.setViewportSize({ width: 320, height: 256 });
  await page.goto(`/books/${book.id}`);
  await page.getByRole("button", { name: "Listen", exact: true }).click();
  const player = page.getByRole("region", { name: "Audiobook player" });
  const looking = player.getByRole("button", { name: "Just looking" });
  await expect(looking).toBeVisible();
  const menu = page.getByRole("navigation", { name: "Main" });
  const { top, bottom } = await edgesOf(player);
  expect(top).toBeGreaterThanOrEqual(0);
  expect(bottom).toBeLessThan((await edgesOf(menu)).top);
  expect((await edgesOf(menu)).bottom).toBeLessThanOrEqual(256);
  await player.getByRole("button", { name: "Pause" }).click();
  await looking.click();
  await expect(looking).toBeHidden();
});

test("the wheel moves the page over the player too", async ({
  page,
  audiobookDir,
  isMobile,
}) => {
  test.skip(isMobile, "a phone has none");
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, "Two Files", [
    "01 one.mp3",
    "02 two.mp3",
  ]);
  await page.setViewportSize({ width: 1280, height: 400 });
  await page.goto(`/books/${book.id}`);
  await page.getByRole("button", { name: "Listen", exact: true }).click();
  const player = page.getByRole("region", { name: "Audiobook player" });
  await player.getByRole("button", { name: "Just looking" }).click();
  for (const width of [1280, 600]) {
    await page.setViewportSize({ width, height: 400 });
    await page.evaluate(() => scrollTo(0, 0));
    await player.hover();
    await page.mouse.wheel(0, 120);
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(120);
  }
});

test("the rail's foot stays in sight in a low window", async ({
  page,
  ebookDir,
  isMobile,
}) => {
  test.skip(isMobile, "phones have no rail");
  await setupAdmin(page);
  await createMember(page);
  const importDir = join(ebookDir, "_import");
  mkdirSync(importDir, { recursive: true });
  writeFileSync(
    join(importDir, "a.epub"),
    buildEpub({ title: "A", authors: ["Ada"] }),
  );
  const held = Promise.withResolvers<void>();
  await page.route("**/api/v1/uploads/import-batch", async (route) => {
    if (route.request().method() === "POST") await held.promise;
    await route.continue();
  });
  // The stub's search would ask for a decision about the book.
  await page.route("**/api/v1/uploads/import-batch/lookup*", (route) =>
    route.fulfill({
      json: { foundBy: null, match: null, candidates: [], doubtfulIsbns: [] },
    }),
  );
  await page.setViewportSize({ width: 853, height: 480 });
  await page.goto("/settings/import-ebooks");
  await page.getByRole("button", { name: "Import 1 book" }).first().click();
  const rail = page.getByRole("navigation", { name: "Main" });
  const pill = rail.getByRole("button", { name: "Importing books" });
  const account = rail.getByRole("button", { name: /^Account: / });
  for (const control of [pill, account]) {
    await expect(control).toBeInViewport({ ratio: 1 });
  }
  const locations = rail.getByRole("link", { name: "Locations" });
  await locations.focus();
  expect((await edgesOf(locations)).bottom).toBeLessThan(
    (await edgesOf(pill)).top,
  );
  held.resolve();
});

test("what gets the focus is not behind what stands at the bottom", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "only phones have a bar there without the player");
  await setupAdmin(page);
  for (let i = 10; i < 40; i++) {
    await createBook(page, { title: `Book ${i}`, copy: {} });
  }
  await page.goto("/library");
  const bar = page.getByRole("navigation", { name: "Main" });
  for (const title of ["Book 30", "Book 25", "Book 20"]) {
    const link = page.getByRole("link", { name: new RegExp(title) });
    await link.focus();
    await expect
      .poll(
        async () => (await edgesOf(bar)).top - (await edgesOf(link)).bottom,
        { message: title },
      )
      .toBeGreaterThan(0);
  }
});

/** The phone page must fit its width: nothing may push it sideways. */
async function expectNoSidewaysScroll(page: Page) {
  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  expect(fits).toBe(true);
}

test("a long unbroken title does not make pages scroll sideways", async ({
  page,
  isMobile,
  playwright,
  baseURL,
}) => {
  await setupAdmin(page);
  const title = "Unbreakable".repeat(28).slice(0, 300);
  const book = await createBook(page, { title, copy: {} });

  // Another member finishes the book, so it appears in the Household feed.
  const member = await createMember(page);
  const ben = await playwright.request.newContext({ baseURL });
  await signIn(ben, member);
  await finishBook(ben, book.id, today());
  await ben.dispose();

  await page.goto("/household");
  await expect(
    page.getByRole("list", { name: "Recent activity" }),
  ).toContainText(title);
  if (isMobile) await expectNoSidewaysScroll(page);

  await page.goto("/library");
  await expect(page.getByText(title).first()).toBeVisible();
  if (isMobile) await expectNoSidewaysScroll(page);

  await page.goto(`/books/${book.id}`);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  if (isMobile) await expectNoSidewaysScroll(page);
});

test("the user list shows full names in German", async ({ page }) => {
  await setupAdmin(page);
  await createMember(page, {
    name: "Katharina",
    email: "katharina@example.com",
    password: "password123",
  });
  await setLanguage(page, "de");
  await page.goto("/settings/users");
  await expect(
    page.getByRole("button", { name: "Passwort zurücksetzen" }),
  ).toBeVisible();

  const name = page.getByRole("listitem").getByText("Katharina", {
    exact: true,
  });
  expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
});

test("a large household's names do not widen the Statistics page", async ({
  page,
}) => {
  await setupAdmin(page);
  for (const name of ["Ben", "Giulia", "Lucia", "Lea", "Sanne", "Theo"]) {
    await createMember(page, {
      name,
      email: `${name.toLowerCase()}@example.com`,
      password: "password123",
    });
  }
  await page.goto("/statistics");
  const household = page.getByRole("button", {
    name: "Household",
    exact: true,
  });
  await expect(household).toBeAttached();
  await expectNoSidewaysScroll(page);

  await household.click();
  await expect(household).toHaveAttribute("aria-pressed", "true");
});

test.describe("at tablet width (768 px)", () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  for (const [language, code] of [
    ["English", "en"],
    ["Deutsch", "de"],
  ] as const) {
    test(`nothing is cut or overflows in ${language}`, async ({
      page,
      audiobookDir,
    }) => {
      await setupAdmin(page);
      await setLanguage(page, code);

      const lena = await createContact(page, "Lena Kowalski-Brandenburg");
      const today = await daysAgo(page, 0);
      const dune = await createBook(page, {
        title: "The Long Way to a Small Angry Planet",
        copy: {},
      });
      const momo = await createBook(page, { title: "Momo", copy: {} });
      const past = await lendCopy(
        page,
        momo.copies[0]?.id ?? "",
        { id: lena.id },
        await daysAgo(page, 20),
      );
      await returnLoan(page, past.id, today);
      await lendCopy(
        page,
        dune.copies[0]?.id ?? "",
        { id: lena.id },
        await daysAgo(page, 10),
        await daysAgo(page, -4),
      );

      await page.goto("/loans");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(
        page.getByRole("link", { name: dune.title }).first(),
      ).toBeVisible();
      await expectNoSidewaysScroll(page);
      // Cards, not a table, whose actions would be cut at this width.
      await expect(page.getByRole("table")).toHaveCount(0);

      await page.goto("/statistics");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expectNoSidewaysScroll(page);

      const book = await importAudiobook(page, audiobookDir, "Two Files", [
        "01 one.mp3",
        "02 two.mp3",
      ]);
      await page.goto(`/books/${book.id}`);
      await page
        .getByRole("button", {
          name: /^(Listen|Continue listening|Anhören|Weiterhören)$/,
        })
        .click();
      const looking = page.getByRole("button", {
        name: /^(Just looking|Nur reinschauen)$/,
      });
      const player = page.getByRole("region", {
        name: /^(Audiobook player|Hörbuch-Player)$/,
      });
      // With the question first, then without it.
      await expect(player).toBeVisible();
      await expect(looking).toBeVisible();
      await expectNoSidewaysScroll(page);
      await looking.click();
      await expect(looking).toBeHidden();
      await expectNoSidewaysScroll(page);

      // The title keeps room to be read.
      const title = player
        .getByText("Two Files", { exact: true })
        .locator("visible=true");
      await expect(title).toBeVisible();
      expect((await title.boundingBox())?.width).toBeGreaterThan(100);
    });
  }
});
