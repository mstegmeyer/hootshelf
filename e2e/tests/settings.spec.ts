import type { Page } from "@playwright/test";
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
] as const;

test("an admin finds every settings page in one list", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/settings");

  const pages = [
    "Account",
    "Apps & e-readers",
    "Import & export",
    "Users",
    "Genres",
    "Book catalogues",
    "Import e-books",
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

  const pages = ["Account", "Apps & e-readers", "Import & export", "Genres"];
  await expect(settingsList(page)).toHaveCount(pages.length);
  await expect(settingsList(page)).toContainText(pages);

  for (const path of ["users", "catalogues", "import-ebooks"]) {
    await page.goto(`/settings/${path}`);
    await expect(page).toHaveURL(/\/library$/);
  }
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
