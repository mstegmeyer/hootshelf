import type { Locator } from "@playwright/test";
import { createBook, importAudiobook } from "../catalogue.ts";
import { expect, openAccountMenu, setupAdmin, test } from "../fixtures.ts";
import { toasts } from "../toast.ts";

// Scroll bars that take room from the page, as on Windows and with a mouse on
// a Mac. An open menu or dialog locks the page and takes its bar away.
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
test.skip(({ browserName }) => browserName !== "chromium", "WebKit hides them");

for (const width of [1280, 600]) {
  test(`nothing moves sideways when the scroll bar goes, ${width} px wide`, async ({
    page,
    audiobookDir,
  }) => {
    await page.addInitScript(() => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync("::-webkit-scrollbar { width: 15px }");
      document.adoptedStyleSheets.push(sheet);
    });
    await page.setViewportSize({ width, height: 700 });
    await setupAdmin(page);
    const book = await importAudiobook(page, audiobookDir, "Two Files", [
      "01 one.mp3",
      "02 two.mp3",
    ]);
    for (let i = 10; i < 40; i++) {
      await createBook(page, { title: `Book ${i}`, copy: {} });
    }
    await page.goto(`/books/${book.id}`);
    await page.getByRole("button", { name: "Listen", exact: true }).click();
    const player = page.getByRole("region", { name: "Audiobook player" });
    await player.getByRole("button", { name: "Pause" }).click();
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Library", exact: true })
      .click();
    // The book's page has a scroll bar as well, the library none until it is there.
    await expect(page.getByRole("link", { name: /Book 39/ })).toBeVisible();

    const barWidth = () =>
      page.evaluate(() => innerWidth - document.documentElement.clientWidth);
    await expect.poll(barWidth).toBe(15);

    const main = page.getByRole("main");
    /** Kept as elements: behind a dialog no role is left to find them by. */
    const sidesOf = async (...found: Locator[]) => {
      const elements = await Promise.all(
        found.map((locator) => locator.elementHandle()),
      );
      return () =>
        page.evaluate((elements) => {
          const edge = document.querySelector("#main")?.previousElementSibling;
          return [...elements, edge].map((element) => {
            const sides = element?.getBoundingClientRect();
            return [sides?.left, sides?.right];
          });
        }, elements);
    };

    const withMenu = await sidesOf(player, main);
    const beforeMenu = await withMenu();
    await openAccountMenu(page);
    await expect.poll(barWidth).toBe(0);
    expect(await withMenu()).toEqual(beforeMenu);
    await page.keyboard.press("Escape");
    await expect.poll(barWidth).toBe(15);

    const select = page.getByRole("button", { name: "Select", exact: true });
    const bar = page.getByRole("region", { name: "Selected books" });
    await select.click();
    await page.getByRole("checkbox", { name: "Book 39" }).check();
    await bar.getByRole("button", { name: "Remove" }).click();
    await select.click();
    await page.getByRole("checkbox", { name: "Book 38" }).check();
    const withDialog = await sidesOf(
      player,
      main,
      bar.getByText("1 selected"),
      bar.getByRole("button", { name: /shown$/ }),
      toasts(page).getByRole("listitem"),
    );
    const beforeDialog = await withDialog();
    await bar.getByRole("button", { name: "Move", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect.poll(barWidth).toBe(0);
    expect(await withDialog()).toEqual(beforeDialog);
  });
}
