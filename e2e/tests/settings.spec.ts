import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { BrowserContext, Page } from "@playwright/test";
import { buildEpub } from "../../apps/server/src/test/epub.ts";
import { searchIndex } from "../../apps/web/src/features/settings/settings-search.ts";
import { languages } from "../../packages/locales/src/web.ts";
import { createBook } from "../catalogue.ts";
import {
  createMember,
  expect,
  openAccountMenu,
  setupAdmin,
  test,
} from "../fixtures.ts";
import { signIn } from "../reading.ts";

const settingsTabs = (page: Page) =>
  page
    .getByRole("navigation", { name: /^(Settings|Einstellungen)$/ })
    .getByRole("link");

const currentTab = (page: Page) =>
  settingsTabs(page).and(page.locator("[aria-current]"));

const allTabs = [
  "You",
  "Listening",
  "Devices",
  "Household",
  "Genres",
  "Catalogues",
  "Files",
  "About",
];

const oldAddresses = [
  ["/account", "/settings/you", "You"],
  ["/settings", "/settings/you", "You"],
  ["/settings/account", "/settings/you", "You"],
  ["/settings/apps", "/settings/devices", "Devices"],
  ["/users", "/settings/household", "Household"],
  ["/settings/users", "/settings/household", "Household"],
  ["/settings/sharing", "/settings/household", "Household"],
  ["/settings/import-export", "/settings/files", "Files"],
  ["/genres", "/settings/genres", "Genres"],
  ["/catalogues", "/settings/catalogues", "Catalogues"],
  ["/import", "/settings/import-ebooks", "Files"],
  ["/reading-import", "/settings/reading-import", "Files"],
] as const;

async function signInAsMember(page: Page, context: BrowserContext) {
  const member = await createMember(page);
  await context.clearCookies();
  await signIn(page.request, member);
}

/**
 * The tabs that are not all in the window, or whose word does not fit into
 * them, and how many rows they stand in.
 */
const tabsNow = (page: Page) =>
  page
    .locator("main nav")
    .getByRole("link")
    .evaluateAll((links) => {
      const isInside = (inner: DOMRect, outer: DOMRect) =>
        inner.left >= outer.left &&
        inner.right <= outer.right &&
        inner.top >= outer.top &&
        inner.bottom <= outer.bottom;
      const view = new DOMRect(0, 0, innerWidth, innerHeight);
      const cut = links.filter((link) => {
        const box = link.getBoundingClientRect();
        const words = document.createRange();
        words.selectNodeContents(link);
        return (
          !isInside(box, view) || !isInside(words.getBoundingClientRect(), box)
        );
      });
      return {
        count: links.length,
        cut: cut.map((link) => link.textContent),
        rows: new Set(links.map((link) => link.getBoundingClientRect().top))
          .size,
      };
    });

test("all eight tabs are in sight at 390, 768 and 1280 px", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("language", "de"));
  await setupAdmin(page);
  for (const [width, rows] of [
    [390, 2],
    [768, 2],
    [1280, 1],
  ] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/settings");
    await expect(settingsTabs(page)).toHaveText([
      "Du",
      "Hören",
      "Geräte",
      "Haushalt",
      "Genres",
      "Kataloge",
      "Dateien",
      "Info",
    ]);
    expect(await tabsNow(page), `${width} px`).toEqual({
      count: 8,
      cut: [],
      rows,
    });
  }
});

for (const language of Object.keys(languages)) {
  test(`no tab is cut on a phone in ${language}`, async ({ page }) => {
    await page.addInitScript(
      (language) => localStorage.setItem("language", language),
      language,
    );
    await setupAdmin(page);
    await page.goto("/settings");
    const tabs = page.locator("main nav").getByRole("link");
    await expect(tabs).toHaveCount(8);
    for (const size of ["100%", "200%"]) {
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = size;
      }, size);
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 844 });
        expect(await tabsNow(page), `${width} px at ${size}`).toEqual({
          count: 8,
          cut: [],
          rows: 2,
        });
      }
    }
  });
}

test("each tab opens its page", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/library");
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings\/you$/);
  await expect(settingsTabs(page)).toHaveText(allTabs);

  for (const name of allTabs) {
    await settingsTabs(page).getByText(name, { exact: true }).click();
    await expect(page).toHaveURL(
      new RegExp(`/settings/${name.toLowerCase()}$`),
    );
    await expect(currentTab(page)).toHaveText(name);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Settings",
    );
    await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible();
    await expect(page).toHaveTitle(`${name} · Settings · Hootshelf`);
  }

  await settingsTabs(page).filter({ hasText: "Genres" }).focus();
  await page.keyboard.press("Enter");
  await expect(currentTab(page)).toHaveText("Genres");
  await expect(currentTab(page)).toBeFocused();
  await page.goBack();
  await expect(currentTab(page)).toHaveText("About");
});

test("a tab pressed far down shows its page from the top", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await setupAdmin(page);
  await page.goto("/settings/devices");
  const last = page.getByRole("region", { name: "Assistants and scripts" });
  await last.scrollIntoViewIfNeeded();
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  const tab = settingsTabs(page).filter({ hasText: "Listening" });
  await expect(tab).toBeInViewport({ ratio: 1 });
  const before = await tab.boundingBox();
  await tab.click();
  await expect(currentTab(page)).toHaveText("Listening");

  const main = page.getByRole("main");
  await expect(main.getByText("Speed").first()).toBeInViewport();
  // It stays under the finger.
  expect((await tab.boundingBox())?.y).toBeCloseTo(before?.y ?? 0, 0);
});

test("a member finds no admin pages in the settings", async ({
  page,
  context,
}) => {
  await setupAdmin(page);
  await signInAsMember(page, context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/settings");
  const tabs = ["You", "Listening", "Devices", "Genres", "Files", "About"];
  await expect(settingsTabs(page)).toHaveText(tabs);
  expect(await tabsNow(page)).toEqual({ count: 6, cut: [], rows: 2 });

  for (const path of [
    "household",
    "users",
    "sharing",
    "catalogues",
    "import-ebooks",
    "import-audiobooks",
  ]) {
    await page.goto(`/settings/${path}`);
    await expect(page).toHaveURL(/\/settings\/you$/);
  }
});

test("a member sees only the own part of Files", async ({ page, context }) => {
  await setupAdmin(page);
  await signInAsMember(page, context);
  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  await page.goto("/settings/files");

  await expect(
    page.getByRole("region", { name: "Bring books in" }),
  ).toContainText("Your reading history");
  await expect(
    page.getByRole("link", { name: "Download: Library" }),
  ).toBeVisible();
  await expect(page.getByText("From the folders on the server")).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "How files are named" }),
  ).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  expect(
    asked.filter((url) => /uploads\/waiting|file-patterns/.test(url)),
  ).toEqual([]);

  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByRole("tab", { name: "Upload a file" }).click();
  await expect(dialog.getByText("EPUB or PDF file")).toBeVisible();
  await expect(dialog.getByRole("link", { name: /Many files/ })).toHaveCount(0);
});

test("the files that wait on the server are counted", async ({
  page,
  ebookDir,
  audiobookDir,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/files");
  const bringIn = page.getByRole("region", { name: "Bring books in" });
  await expect(bringIn).toContainText("Nothing is waiting.");
  await expect(
    bringIn.getByRole("link", { name: "Look through the e-books" }),
  ).toBeVisible();
  await bringIn
    .getByRole("link", { name: "Look through the audiobooks" })
    .click();
  await expect(page).toHaveURL(/\/settings\/import-audiobooks$/);
  await expect(currentTab(page)).toHaveText("Files");

  const ebooks = join(ebookDir, "_import");
  mkdirSync(ebooks, { recursive: true });
  for (const title of ["Dune", "Emma"]) {
    writeFileSync(
      join(ebooks, `${title}.epub`),
      buildEpub({ title, authors: ["Ada Author"] }),
    );
  }
  await page
    .getByRole("main")
    .getByRole("link", { name: "Files", exact: true })
    .last()
    .click();
  await expect(bringIn).toContainText("2 e-books are waiting.");
  await bringIn.getByRole("link", { name: "Look through the e-books" }).click();
  await expect(page).toHaveURL(/\/settings\/import-ebooks$/);
  await expect(currentTab(page)).toHaveText("Files");

  const audiobook = join(audiobookDir, "_import", "Persuasion");
  mkdirSync(audiobook, { recursive: true });
  writeFileSync(join(audiobook, "1.mp3"), "");
  await page.goto("/settings/files");
  await expect(bringIn).toContainText("2 e-books and 1 audiobook are waiting.");
  await bringIn
    .getByRole("link", { name: "Look through the audiobooks" })
    .click();
  await expect(page).toHaveURL(/\/settings\/import-audiobooks$/);
});

test("the import pages are linked when the count of waiting files fails", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.route("**/api/v1/uploads/waiting", (route) =>
    route.fulfill({ status: 500, json: {} }),
  );
  await page.goto("/settings/files");
  const bringIn = page.getByRole("region", { name: "Bring books in" });
  const again = bringIn.getByRole("button", { name: "Try again" });
  // After the tries that go by themselves.
  await expect(again).toBeVisible({ timeout: 15_000 });
  await expect(bringIn.getByRole("alert")).toBeVisible();
  for (const name of ["e-books", "audiobooks"]) {
    await expect(
      bringIn.getByRole("link", { name: `Look through the ${name}` }),
    ).toBeVisible();
  }

  await page.unroute("**/api/v1/uploads/waiting");
  await again.click();
  await expect(bringIn).toContainText("Nothing is waiting.");
  await expect(bringIn.getByRole("alert")).toHaveCount(0);
});

test("the account menu has one entry for the settings", async ({
  page,
  isMobile,
}) => {
  await setupAdmin(page);
  await createMember(page);
  await page.goto("/library");
  await openAccountMenu(page);

  await expect(page.getByRole("menuitem")).toHaveText([
    ...(isMobile ? ["Household", "Locations"] : []),
    "Settings",
    "Support Hootshelf",
    "Sign out",
  ]);
});

test("the old addresses lead to the settings and keep the hash", async ({
  page,
}) => {
  await setupAdmin(page);
  for (const [from, to, tab] of oldAddresses) {
    await page.goto(`${from}?title=Dune#place`);
    await expect(page).toHaveURL(new RegExp(`${to}\\?title=Dune#place$`));
    await expect(currentTab(page)).toHaveText(tab);
  }

  for (const from of ["/account", "/settings/apps"]) {
    await page.goto(`${from}#phone-app`);
    await expect(page).toHaveURL(/\/settings\/devices#phone-app$/);
    await expect(
      page.getByRole("region", { name: "Phone app" }),
    ).toBeInViewport();
  }
  await page.goto("/settings/apps#koreader-setup");
  await expect(
    page.getByText("Open a book downloaded from Hootshelf"),
  ).toBeInViewport();
});

test("About says which version runs here and where to get help", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/about");
  const { version } = await (await page.request.get("/api/v1/instance")).json();
  const about = page.getByRole("region", { name: "Hootshelf" });
  await expect(about).toContainText(`Version ${version}`);
  await expect(
    about.getByRole("link", { name: "Open the guide" }),
  ).toHaveAttribute("href", "https://github.com/mstegmeyer/hootshelf/wiki");

  await about.getByRole("link", { name: "Read the list" }).click();
  await expect(page).toHaveURL(/\/settings\/open-source$/);
  await expect(currentTab(page)).toHaveText("About");
  await expect(
    page.getByRole("heading", { level: 2, name: "Open-source software" }),
  ).toBeVisible();
});

test("no settings page scrolls sideways", async ({ page, ebookDir }) => {
  await page.addInitScript(() => localStorage.setItem("language", "de"));
  await setupAdmin(page);
  await createMember(page, {
    name: "Maximiliane Oberhuber-Brandenburg",
    email: "maximiliane.oberhuber-brandenburg@example.com",
    password: "password123",
  });
  await createBook(page, { title: "Die Vermessung der Welt", copy: {} });
  const importDir = join(ebookDir, "_import");
  mkdirSync(importDir, { recursive: true });
  for (const title of [
    "Die Vermessung der Welt",
    "Donaudampfschifffahrtsgesellschaftskapitänswitwenrentenversicherung",
    "Der lange Weg zu einem kleinen zornigen Planeten",
  ]) {
    writeFileSync(
      join(importDir, `${title}.epub`),
      buildEpub({ title, authors: ["Ada Author"], isbn: "9780140328721" }),
    );
  }

  for (const width of [375, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const [path, ready] of [
      ["/you", page.getByLabel("Name", { exact: true })],
      ["/listening", page.getByRole("switch")],
      ["/devices", page.getByText("Noch keine App-Passwörter.")],
      ["/household", page.getByText("maximiliane.oberhuber")],
      ["/genres", page.getByRole("button", { name: /^Krimi/ })],
      ["/catalogues", page.getByText("Open Library").first()],
      ["/files", page.getByRole("radio").first()],
      ["/import-ebooks", page.getByRole("combobox").nth(2)],
      ["/reading-import", page.getByText("CSV-Datei wählen")],
      ["/about", page.getByText(/^Version/)],
      ["/open-source", page.getByText("hono", { exact: true }).first()],
    ] as const) {
      await page.goto(`/settings${path}`);
      await expect(ready).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, `/settings${path} at ${width} px`).toBeLessThanOrEqual(
        0,
      );
    }
  }
});

test("the genre's editor is beside the list at 1280 px", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setupAdmin(page);
  await page.goto("/settings/genres");
  const list = page.getByRole("list", { name: "Genres" });
  await list.getByRole("button", { name: /^Crime/ }).click();
  const [listBox, editorBox] = await Promise.all([
    list.boundingBox(),
    page.getByRole("region", { name: "Crime" }).boundingBox(),
  ]);
  expect(editorBox?.y).toBe(listBox?.y);
});

test("the licences of the software in Hootshelf are listed", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/open-source");

  const server = page.getByRole("region", { name: "Server" });
  const hono = server.getByRole("listitem").filter({ hasText: /^hono/ });
  await expect(hono.getByText("Permission is hereby granted")).toBeHidden();
  await hono.getByText("hono", { exact: true }).click();
  await expect(hono.getByText("Permission is hereby granted")).toBeVisible();

  await expect(
    page
      .getByRole("region", { name: "Speech models" })
      .getByRole("link", { name: "Cohere" })
      .first(),
  ).toBeVisible();
});

test("a name typed and then another tab pressed is saved", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/settings/you");
  await page.getByLabel("Name", { exact: true }).fill("Mara Neu");
  await settingsTabs(page).filter({ hasText: "Genres" }).click();
  await expect(currentTab(page)).toHaveText("Genres");
  await settingsTabs(page).filter({ hasText: "You" }).click();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
    "Mara Neu",
  );
});

test("Enter saves the name, says so, and the last text wins", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/you");
  const sent: string[] = [];
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/account", async (route) => {
    sent.push(route.request().postDataJSON().name);
    if (sent.length === 1) await held;
    await route.continue();
  });
  const name = page.getByLabel("Name", { exact: true });
  await name.fill("First");
  await name.press("Enter");
  await name.fill("Second");
  await name.press("Enter");
  expect(sent).toEqual(["First"]);
  release();
  await expect(
    page.getByRole("status").filter({ hasText: "Saved" }),
  ).toBeVisible();
  expect(sent).toEqual(["First", "Second"]);
  await page.reload();
  await expect(name).toHaveValue("Second");
});

/** Holds the first saving of the account back until `release`. */
async function holdSaving(page: Page, status?: number) {
  const sent: string[] = [];
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/account", async (route) => {
    sent.push(route.request().postDataJSON().name);
    if (sent.length === 1) await held;
    if (status) return route.fulfill({ status, json: {} });
    await route.continue().catch(() => {});
  });
  return { sent, release: () => release() };
}

test("a name refused after the tab was left is sent and told of once", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/you");
  const { sent, release } = await holdSaving(page, 500);
  await page.getByLabel("Name", { exact: true }).fill("Mara Neu");
  await settingsTabs(page).filter({ hasText: "Genres" }).click();
  // The tab is marked before its page is there.
  await expect(page.getByRole("list", { name: "Genres" })).toBeVisible();
  release();
  await expect(page.getByText(/^Name: /)).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(sent).toEqual(["Mara Neu"]);
  await expect(page.getByText(/^Name: /)).toHaveCount(1);
});

test("the old name typed again wins over one under way when the page closes", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/you");
  const name = page.getByLabel("Name", { exact: true });
  await expect(name).not.toHaveValue("");
  const old = await name.inputValue();
  const { sent } = await holdSaving(page);
  await name.fill("Second thoughts");
  await name.press("Enter");
  await expect.poll(() => sent).toEqual(["Second thoughts"]);
  await name.fill(old);
  // Playwright does not see what a page that really goes sends.
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pagehide")));
  await expect.poll(() => sent).toEqual(["Second thoughts", old]);
});

test("Saved stays its time when the field is left unchanged", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/you");
  const name = page.getByLabel("Name", { exact: true });
  await name.fill("Mara Neu");
  await name.press("Enter");
  const saved = page.getByRole("status").filter({ hasText: "Saved" });
  await expect(saved).toBeVisible();
  await name.press("Tab");
  expect(await saved.count()).toBe(1);
  await expect(saved).toHaveCount(0);
});

test("a name is saved when the page is reloaded", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/settings/you");
  const name = page.getByLabel("Name", { exact: true });
  await name.fill("Reloaded");
  await page.reload();
  await expect(name).toHaveValue("Reloaded");
});

test("an emptied name stays, with its reason", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/settings/you");
  const name = page.getByLabel("Name", { exact: true });
  await name.fill("");
  await name.press("Tab");
  await expect(page.getByRole("alert")).toHaveText("Enter a name.");
  await expect(name).toHaveValue("");

  // Left like that, the message of the whole app says so.
  await settingsTabs(page).filter({ hasText: "About" }).click();
  await expect(page.getByText("Name: Enter a name.").first()).toBeVisible();
});

test("changing the password", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/settings/you");
  await expect(page.getByLabel("Current password")).toBeHidden();
  await page.getByRole("button", { name: "Change" }).click();
  await page.getByLabel("Current password").fill("password123");
  await page.getByLabel("New password").fill("password456");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Your password was changed.")).toBeVisible();
});

test("the search leads to the setting and lights it up", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/settings/you");
  const search = page.getByRole("searchbox", { name: "Find a setting" });
  await search.fill("google");
  await page.getByRole("link", { name: /Google Books API key/ }).click();
  await expect(page).toHaveURL(/\/settings\/catalogues#google-books-key$/);
  await expect(currentTab(page)).toHaveText("Catalogues");
  const key = page.locator("#google-books-key");
  await expect(key).toHaveAttribute("data-lit");
  await expect(key).toBeInViewport();
  await expect(key).not.toHaveAttribute("data-lit");
});

test("a setting chosen without a mouse takes the focus", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/settings/you");
  const search = page.getByRole("searchbox", { name: "Find a setting" });
  await search.fill("google");
  // Not with Tab, which passes links by in WebKit.
  await page.getByRole("link", { name: /Google Books API key/ }).press("Enter");
  await expect(page).toHaveURL(/#google-books-key$/);
  await expect(page.locator("#google-books-key")).toBeFocused();

  await search.fill("password");
  await search.press("Enter");
  await expect(page).toHaveURL(/\/settings\/you#/);
  await expect(
    page.locator(`[id="${page.url().split("#")[1]}"]`),
  ).toBeFocused();
});

test("the search results close on Escape and on a click elsewhere", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/you");
  const search = page.getByRole("searchbox", { name: "Find a setting" });
  const result = page.getByRole("link", { name: /Google Books API key/ });

  await search.fill("google");
  await result.focus();
  await page.keyboard.press("Escape");
  await expect(result).toHaveCount(0);
  await expect(search).toBeFocused();

  await search.fill("google");
  await expect(result).toBeVisible();
  await page.getByRole("heading", { level: 1 }).click();
  await expect(result).toHaveCount(0);
});

test("the search finds the genres when there are none", async ({ page }) => {
  await setupAdmin(page);
  await page.route("**/api/v1/genres", (route) => route.fulfill({ json: [] }));
  await page.goto("/settings/genres");
  await expect(page.getByRole("list", { name: "Genres" })).toHaveCount(0);
  await expect(page.locator("#genres")).toHaveCount(1);
});

test("every setting the search knows is on its page", async ({ page }) => {
  await setupAdmin(page);
  for (const { tab, anchor } of searchIndex) {
    await page.goto(`/settings/${tab}`);
    await expect(page.locator(`[id="${anchor}"]`)).toHaveCount(1);
  }
});
