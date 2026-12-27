import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { buildEpub } from "../../apps/server/src/test/epub.ts";
import { createBook } from "../catalogue.ts";
import {
  createMember,
  expect,
  openAccountMenu,
  openSettings,
  setupAdmin,
  test,
} from "../fixtures.ts";
import { signIn } from "../reading.ts";

const settingsList = (page: Page) =>
  page.getByRole("navigation", { name: "Settings" }).getByRole("link");

const oldAddresses = [
  ["/account", "/settings/account", "Account"],
  ["/users", "/settings/users", "Users"],
  ["/genres", "/settings/genres", "Genres"],
  ["/catalogues", "/settings/catalogues", "Book catalogues"],
  ["/import", "/settings/import-ebooks", "Import e-books"],
  ["/settings/sharing", "/settings/users", "Users"],
] as const;

test("an admin finds every settings page in one list", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/settings");

  const pages = [
    "Account",
    "Apps & e-readers",
    "Listening",
    "Import & export",
    "Users",
    "Genres",
    "Book catalogues",
    "Files & folders",
    "Open-source software",
  ];
  await expect(settingsList(page)).toHaveCount(pages.length);
  await expect(settingsList(page)).toContainText(pages);

  for (const name of pages) {
    await page.goto("/library");
    await openSettings(page, name);
    const heading = page.getByRole("heading", { level: 1 });
    await expect(heading).toHaveText(name);
    await expect(heading).toHaveCount(1);
    await expect(page).toHaveTitle(`${name} · Hootshelf`);
  }
});

test("a member finds no admin pages in the settings", async ({
  page,
  context,
}) => {
  await setupAdmin(page);
  const member = await createMember(page);
  await context.clearCookies();
  await signIn(page.request, member);
  await page.goto("/settings");

  const pages = [
    "Account",
    "Apps & e-readers",
    "Listening",
    "Import & export",
    "Genres",
    "Open-source software",
  ];
  await expect(settingsList(page)).toHaveCount(pages.length);
  await expect(settingsList(page)).toContainText(pages);

  for (const path of [
    "users",
    "sharing",
    "catalogues",
    "files",
    "import-ebooks",
  ]) {
    await page.goto(`/settings/${path}`);
    await expect(page).toHaveURL(/\/library$/);
  }
});

test("an admin imports e-books from Import & export", async ({
  page,
  isMobile,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/import-export");
  await page.getByRole("link", { name: "Import e-books" }).click();
  await expect(page).toHaveURL(/\/settings\/import-ebooks$/);
  if (!isMobile) {
    await expect(
      settingsList(page).and(page.locator('[aria-current="page"]')),
    ).toHaveText("Import & export");
  }
  await page
    .getByRole("main")
    .getByRole("link", { name: "Import & export" })
    .filter({ visible: true })
    .last()
    .click();
  await expect(page).toHaveURL(/\/settings\/import-export$/);
});

test("a member is not offered the e-book import", async ({ page, context }) => {
  await setupAdmin(page);
  const member = await createMember(page);
  await context.clearCookies();
  await signIn(page.request, member);
  await page.goto("/settings/import-export");

  await expect(
    page.getByRole("region", { name: "Export as CSV" }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Import e-books" }),
  ).toHaveCount(0);

  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByRole("tab", { name: "Upload a file" }).click();
  await expect(dialog.getByText("EPUB or PDF file")).toBeVisible();
  await expect(dialog.getByRole("link", { name: /Many files/ })).toHaveCount(0);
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
  for (const [from, to, name] of oldAddresses) {
    await page.goto(`${from}#place`);
    await expect(page).toHaveURL(new RegExp(`${to}#place$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
  }

  await page.goto("/account#phone-app");
  await expect(page).toHaveURL(/\/settings\/apps#phone-app$/);
  await expect(
    page.getByRole("region", { name: "Phone app" }),
  ).toBeInViewport();
});

test("a wide window shows the list beside the page", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await setupAdmin(page);
  await page.goto("/library");
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Settings" }).click();

  await expect(page).toHaveURL(/\/settings\/account$/);
  const current = page
    .getByRole("navigation", { name: "Settings" })
    .locator("[aria-current=page]");
  await expect(current).toHaveText("Account");
  await expect(
    page.getByRole("navigation", { name: "Main" }).locator("[aria-current]"),
  ).toHaveCount(0);

  await settingsList(page).filter({ hasText: "Genres" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/settings\/genres$/);
  await expect(current).toHaveText("Genres");
  await expect(current).toBeFocused();

  await page.goBack();
  await expect(page).toHaveURL(/\/settings\/account$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/library$/);
});

for (const width of [375, 820]) {
  test(`the settings are a list with pages to go back from at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await setupAdmin(page);
    await page.goto("/library");
    await openAccountMenu(page);
    await page.getByRole("menuitem", { name: "Settings" }).click();

    await expect(page).toHaveURL(/\/settings$/);
    await expect(page).toHaveTitle("Settings · Hootshelf");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Settings",
    );
    const genres = settingsList(page).filter({ hasText: "Genres" });
    await expect(genres).toContainText("Add, rename or delete");

    await genres.click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Genres");
    await expect(settingsList(page)).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/\/settings$/);

    await genres.click();
    await page
      .getByRole("main")
      .getByRole("link", { name: "Settings", exact: true })
      .click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(genres).toBeVisible();

    for (const url of [/\/genres$/, /\/settings$/, /\/library$/]) {
      await page.goBack();
      await expect(page).toHaveURL(url);
    }
  });
}

test("the list opens Account when the window becomes wide", async ({
  page,
}) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await setupAdmin(page);
  await page.goto("/settings");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");

  await page.setViewportSize({ width: 1180, height: 820 });
  await expect(page).toHaveURL(/\/settings\/account$/);
  await expect(settingsList(page).first()).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("no settings page scrolls sideways", async ({ page, audiobookDir }) => {
  await page.addInitScript(() => localStorage.setItem("language", "de"));
  await setupAdmin(page);
  await createMember(page, {
    name: "Maximiliane Oberhuber-Brandenburg",
    email: "maximiliane.oberhuber-brandenburg@example.com",
    password: "password123",
  });
  await createBook(page, { title: "Die Vermessung der Welt", copy: {} });
  const importDir = join(audiobookDir, "_import");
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
      ["", page.getByRole("heading", { level: 1 })],
      ["/account", page.getByLabel("Neues Passwort")],
      ["/apps", page.getByText("Noch keine App-Passwörter.")],
      ["/listening", page.getByRole("switch")],
      ["/import-export", page.getByRole("link", { name: "Bibliothek (CSV)" })],
      ["/users", page.getByText("maximiliane.oberhuber")],
      ["/sharing", page.getByRole("switch")],
      ["/genres", page.getByRole("button", { name: /^Krimi/ })],
      ["/catalogues", page.getByText("Open Library").first()],
      ["/files", page.getByRole("radio").first()],
      ["/import-ebooks", page.getByRole("combobox").nth(2)],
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
