import type { Browser, Page } from "@playwright/test";
import {
  admin,
  createMember,
  expect,
  openAccountMenu,
  setLanguage,
  setupAdmin,
  test,
} from "../fixtures.ts";

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name, exact: true });

/** Signs in on a browser of its own, which asks for `locale`. */
async function signInElsewhere(
  browser: Browser,
  baseURL: string | undefined,
  locale: string,
  account: { email: string; password: string },
) {
  const context = await browser.newContext({ baseURL, locale });
  const page = await context.newPage();
  await page.goto("/login");
  await page.locator("input[name=email]").fill(account.email);
  await page.locator("input[name=password]").fill(account.password);
  await page.locator("button[type=submit]").click();
  await expect(page).toHaveURL(/\/today$/);
  await page.goto("/library");
  return page;
}

test("the language is chosen in the settings, not in the account menu", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/account");
  await openAccountMenu(page);
  await expect(page.getByRole("menuitemradio")).toHaveText([
    "Automatic",
    "Light",
    "Dark",
  ]);
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await page.goto("/settings/account");

  const language = page.getByRole("combobox", { name: "Language" });
  await expect(language).toHaveValue("auto");
  await language.selectOption("Deutsch");
  await expect(page.getByRole("heading", { name: "Dein Konto" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "de");

  await page.goto("/library");
  const nav = page.getByRole("navigation");
  for (const label of ["Heute", "Bibliothek", "Journal", "Personen"]) {
    await expect(
      nav.getByRole("link", { name: label, exact: true }),
    ).toBeVisible();
  }

  await page.goto("/settings/account");
  await page
    .getByRole("combobox", { name: "Sprache" })
    .selectOption({ index: 0 });
  await expect(
    page.getByRole("heading", { name: "Your account" }),
  ).toBeVisible();
});

test("the language follows the person, and signing out ends it", async ({
  page,
  browser,
  baseURL,
}) => {
  await setupAdmin(page);
  await setLanguage(page, "fr");

  const elsewhere = await signInElsewhere(browser, baseURL, "de-DE", admin);
  await expect(heading(elsewhere, "Bibliothèque")).toBeVisible();
  await elsewhere.getByRole("button", { name: /^Compte/ }).click();
  await elsewhere.getByRole("menuitem", { name: "Se déconnecter" }).click();
  await expect(heading(elsewhere, "Anmelden")).toBeVisible();
  await elsewhere.context().close();
});

test("a language an older version left in the browser stays", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  await page.evaluate(() => localStorage.setItem("language", "de-DE"));
  await page.goto("/settings/account");
  await expect(page.getByRole("heading", { name: "Dein Konto" })).toBeVisible();

  const language = page.getByRole("combobox", { name: "Sprache" });
  await expect(language).toHaveValue("de");
  await language.selectOption({ index: 0 });
  await expect(
    page.getByRole("heading", { name: "Your account" }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByRole("combobox", { name: "Language" })).toHaveValue(
    "auto",
  );
});

test("an admin sets the language new users start with", async ({
  page,
  browser,
  baseURL,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/users");
  const saved = page.waitForResponse(/default-language$/);
  const language = page.getByRole("combobox", {
    name: "Language for new people",
  });
  await expect(language).toHaveValue("auto");
  await language.selectOption("Deutsch");
  expect((await saved).ok()).toBe(true);
  await page.reload();
  await expect(language).toHaveValue("de");
  await expect(
    page.getByRole("heading", { name: "Who can sign in" }),
  ).toBeVisible();

  const member = await createMember(page);
  const theirs = await signInElsewhere(browser, baseURL, "en-US", member);
  await expect(heading(theirs, "Bibliothek")).toBeVisible();
  await theirs.goto("/settings/account");
  await theirs
    .getByRole("combobox", { name: "Sprache" })
    .selectOption("English");
  await expect(
    theirs.getByRole("heading", { name: "Your account" }),
  ).toBeVisible();
  await theirs.context().close();
});
