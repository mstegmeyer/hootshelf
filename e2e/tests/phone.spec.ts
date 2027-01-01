import type { Locator, Page } from "@playwright/test";
import { createBook, importAudiobook } from "../catalogue.ts";
import {
  createMember,
  expect,
  openAccountMenu,
  openSettings,
  setupAdmin,
  test,
} from "../fixtures.ts";
import { setStatus } from "../reading.ts";

// What the iPhone needs from the layout, as far as a browser shows it. The
// page can run under the status bar and the home indicator, and iOS zooms
// into a focused field whose text is smaller than 16px.

test.skip(({ isMobile }) => !isMobile, "phone layout");

const german = (page: Page) =>
  page.addInitScript(() => localStorage.setItem("language", "de"));

/** Fails for every visible field whose text is smaller than 16px. */
async function expectFieldsZoomFree(page: Page) {
  const small = await page
    .locator("input:not([type=file]):visible, select:visible, textarea:visible")
    .evaluateAll((fields) =>
      fields
        .filter(
          (field) => Number.parseFloat(getComputedStyle(field).fontSize) < 16,
        )
        .map((field) => field.outerHTML.slice(0, 120)),
    );
  expect(small).toEqual([]);
}

/** Fails when the element is wider than its box or sticks out of the screen. */
async function expectInside(locator: Locator) {
  const { scrollWidth, clientWidth, right } = await locator.evaluate((el) => ({
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
    right: el.getBoundingClientRect().right,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  const width = await locator.page().evaluate(() => window.innerWidth);
  expect(right).toBeLessThanOrEqual(width);
}

/**
 * The safe-area insets that the CSS rules applying to the element refer to.
 * A browser reports the insets as 0, so the rules themselves are checked.
 */
function safeAreasOf(locator: Locator) {
  return locator.evaluate((element) => {
    const found = new Set<string>();
    const visit = (rules: CSSRuleList) => {
      for (const rule of rules) {
        if (
          rule instanceof CSSMediaRule &&
          !matchMedia(rule.conditionText).matches
        )
          continue;
        if (
          rule instanceof CSSStyleRule &&
          element.matches(rule.selectorText)
        ) {
          for (const side of rule.style.cssText.matchAll(
            /safe-area-inset-(\w+)/g,
          ))
            found.add(side[1] ?? "");
        }
        if ("cssRules" in rule) visit((rule as CSSGroupingRule).cssRules);
      }
    };
    for (const sheet of document.styleSheets) visit(sheet.cssRules);
    return [...found].sort();
  });
}

test("the Add dialog fits the phone in German, without small fields", async ({
  page,
}) => {
  await german(page);
  await setupAdmin(page);
  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Buch hinzufügen" });
  await expect(dialog).toBeVisible();
  expect(await safeAreasOf(dialog)).toEqual(["bottom", "top"]);

  await expectInside(dialog);
  await expectInside(dialog.getByRole("tablist"));
  await dialog.getByRole("tab").first().waitFor();
  for (const tab of await dialog.getByRole("tab").all()) {
    await expectInside(tab);
    await tab.click();
    await expectInside(dialog);
    await expectFieldsZoomFree(page);
  }
  await dialog.getByRole("tab", { name: "Suchen" }).click();
  await expectInside(
    dialog.getByRole("button", { name: "Suchen", exact: true }),
  );
});

test("sheets and dialogs keep clear of the safe areas", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Dune",
    pageCount: 600,
    copy: {},
  });
  await setStatus(page.request, book.id, "reading");
  await page.goto(`/books/${book.id}`);
  const menu = page.getByRole("navigation", { name: "Main" });
  expect(await safeAreasOf(menu.locator(".."))).toEqual(["bottom", "top"]);

  await page.getByRole("button", { name: "Update progress" }).click();
  const sheet = page.getByRole("dialog", { name: "Update progress" });
  expect(await safeAreasOf(sheet)).toEqual(["bottom", "top"]);
  await expectFieldsZoomFree(page);
  await sheet.getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const edit = page.getByRole("dialog", { name: "Edit details" });
  expect(await safeAreasOf(edit)).toEqual(["bottom", "top"]);
  await expectInside(edit);
  await expectFieldsZoomFree(page);
});

test("the sort and filter sheet fits the phone in German", async ({ page }) => {
  await german(page);
  await setupAdmin(page);
  // An empty library shows no sorting or filters.
  await createBook(page, { title: "Dune", copy: {} });
  await page.goto("/library");
  const button = page.getByRole("button", { name: "Sortieren und filtern" });
  expect(await button.boundingBox()).toMatchObject({ width: 44, height: 44 });
  await button.click();

  const sheet = page.getByRole("dialog", { name: "Sortieren und filtern" });
  await expect(sheet).toBeVisible();
  expect(await safeAreasOf(sheet)).toEqual(["bottom", "top"]);
  await expectInside(sheet);
  const box = await sheet.boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(
    page.viewportSize()?.height ?? 0,
  );
  for (const group of await sheet.getByRole("radiogroup").all())
    await expectInside(group);
  await expectFieldsZoomFree(page);
  await sheet.getByRole("button", { name: "Fertig" }).scrollIntoViewIfNeeded();
  await expectInside(sheet.getByRole("button", { name: "Zurücksetzen" }));
});

test("the library's fields do not zoom the page", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/library");
  await expect(page.getByRole("searchbox")).toBeVisible();
  await expectFieldsZoomFree(page);
});

test("the account menu leads to the locations", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/library");

  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Locations" }).click();

  await expect(page).toHaveURL(/\/locations$/);
  await expect(page.getByRole("heading", { name: "Locations" })).toBeVisible();
});

test("the account menu on a book page leads to the household", async ({
  page,
}) => {
  await setupAdmin(page);
  await createMember(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);

  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Household" }).click();

  await expect(page).toHaveURL(/\/household$/);
});

test("the genres page and the genre and format selects fit in German", async ({
  page,
}) => {
  await german(page);
  await setupAdmin(page);
  await createBook(page, { title: "Dune", copy: {} });

  await page.goto("/library");
  await openSettings(page, "Genres");
  await expect(page.getByRole("heading", { name: "Genres" })).toBeVisible();
  const list = page.getByRole("list", { name: "Genres" });
  await list.getByRole("button", { name: /^Politik & Gesellschaft/ }).click();
  await expectInside(page.locator("html"));
  for (const row of await list.getByRole("button").all()) {
    expect((await row.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
  await expectFieldsZoomFree(page);
  await page.getByRole("button", { name: "Genre löschen" }).click();
  const undo = list.getByRole("button", {
    name: "Rückgängig: Politik & Gesellschaft gelöscht",
  });
  await expectInside(undo);
  await expectInside(
    list.getByRole("listitem").filter({ hasText: "Rückgängig" }),
  );

  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Buch hinzufügen" });
  await dialog.getByRole("tab", { name: "Von Hand eingeben" }).click();
  const genre = dialog.getByLabel("Genre", { exact: true });
  const formats = dialog.getByRole("group", { name: "Ausgabe" });
  for (const control of [genre, ...(await formats.getByRole("button").all())]) {
    await expect(control).toBeVisible();
    await expectInside(control);
    expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(40);
  }
  await expectInside(dialog);
  await expectFieldsZoomFree(page);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "Sortieren und filtern" }).click();
  const sheet = page.getByRole("dialog", { name: "Sortieren und filtern" });
  await expect(
    sheet.getByRole("button", { name: /^Sortieren nach/ }),
  ).toBeVisible();
  await expectInside(sheet);
});

/** The buttons and links drawn as buttons whose words stick out of them. */
const cutLabels = (page: Page) =>
  page.locator("button:visible, a.rounded-round:visible").evaluateAll((all) =>
    all
      .filter((button) => {
        if (getComputedStyle(button).overflow !== "visible") return false;
        const box = button.getBoundingClientRect();
        const words = document.createRange();
        words.selectNodeContents(button);
        return [...words.getClientRects()].some(
          (line) =>
            line.height > 2 &&
            (line.top < box.top - 1 || line.bottom > box.bottom + 1),
        );
      })
      .map((button) => button.textContent),
  );

const twiceTheSize = (page: Page) =>
  page.addInitScript(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(":root { font-size: 200% }");
    document.adoptedStyleSheets.push(sheet);
  });

test("the menu's words stay clear of each other at twice the size", async ({
  page,
}) => {
  await german(page);
  await twiceTheSize(page);
  await setupAdmin(page);
  await page.goto("/library");
  const menu = page.getByRole("navigation", { name: "Hauptnavigation" });
  await expect(menu).toBeVisible();
  const words = await menu.getByRole("link").evaluateAll((links) =>
    links.map((link) => {
      const range = document.createRange();
      range.selectNodeContents(link);
      const { left, right } = range.getBoundingClientRect();
      return { left, right };
    }),
  );
  expect(words).toHaveLength(5);
  for (const [position, { left }] of words.entries()) {
    expect(left).toBeGreaterThanOrEqual(words[position - 1]?.right ?? 0);
  }
});

test("round buttons hold their words in German at twice the size", async ({
  page,
  audiobookDir,
}) => {
  await german(page);
  await twiceTheSize(page);
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Dune",
    pageCount: 600,
    copy: {},
  });
  await setStatus(page.request, book.id, "reading");

  for (const path of [
    "/library",
    `/books/${book.id}`,
    "/reading",
    "/settings/genres",
    "/settings/import-export",
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading").first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(await cutLabels(page), path).toEqual([]);
  }

  await page.goto(`/books/${book.id}`);
  await page.getByRole("button", { name: "Bearbeiten", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await cutLabels(page)).toEqual([]);

  const heard = await importAudiobook(page, audiobookDir, "Two Files", [
    "01 one.mp3",
    "02 two.mp3",
  ]);
  await page.setViewportSize({ width: 320, height: 664 });
  await page.goto(`/books/${heard.id}`);
  await page.getByRole("button", { name: "Anhören", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Ja, Fortschritt erfassen" }),
  ).toBeVisible();
  expect(await cutLabels(page)).toEqual([]);
});

test("a button has the height that its place gives it", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  const height = (name: string) =>
    page
      .getByRole("dialog")
      .getByRole("button", { name, exact: true })
      .evaluate((button: HTMLElement) => button.offsetHeight);

  await page.goto(`/books/${book.id}`);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  expect(await height("Save")).toBe(52);

  await page.goto("/library");
  await page.getByRole("button", { name: "Sort and filter" }).click();
  expect(await height("Reset")).toBe(48);
  expect(await height("Done")).toBe(48);
});

test("a switch keeps its knob at its end at twice the size", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/users");
  const toggle = page.getByRole("switch", { checked: true }).first();
  await expect(toggle).toBeVisible();
  const gaps = () =>
    toggle.evaluate((element) => {
      const track = element.getBoundingClientRect();
      const knob = element.firstElementChild?.getBoundingClientRect();
      return knob && Math.round(track.right - knob.right);
    });
  const gap = await gaps();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  expect(await gaps()).toBe(gap);
});

test("a very long word in a title stays on the book page", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title:
      "Donaudampfschifffahrtsgesellschaftskapitänswitwenrentenversicherung",
    copy: {},
  });
  await page.goto(`/books/${book.id}`);
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toBeVisible();
  await expectInside(heading);
  await expectInside(page.locator("html"));
});
