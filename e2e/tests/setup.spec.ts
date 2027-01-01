import type { Page } from "@playwright/test";
import { createBook } from "../catalogue.ts";
import { admin, createMember, expect, setupAdmin, test } from "../fixtures.ts";
import { setStatus } from "../reading.ts";

const way = (page: Page, name: RegExp) =>
  page
    .getByRole("main")
    .getByRole("link", { name })
    .or(page.getByRole("main").getByRole("button", { name }));
const search = (page: Page) => way(page, /^Search for a book/);
const scan = (page: Page) => way(page, /^Scan a shelf/);
const ebooks = (page: Page) => way(page, /^Bring your e-books/);
const waiting = (page: Page) =>
  page.getByRole("heading", { name: "Your shelves are waiting" });
const findWindow = (page: Page) =>
  page.getByRole("dialog", { name: "Find or add" });

async function createAccount(page: Page) {
  await page.goto("/");
  await expect(page).toHaveURL(/\/setup$/);
  await expect(
    page.getByRole("heading", { name: "Set up your library" }),
  ).toBeVisible();
  await expect(page.getByText(/Forgot your password/)).toHaveCount(0);

  await page.getByLabel("Name").fill(admin.name);
  await page.getByLabel("Email").fill(admin.email);
  await page.getByLabel("Password").fill(admin.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(
    page.getByRole("heading", {
      name: `Welcome, ${admin.name.split(" ")[0]}. What is your first book?`,
    }),
  ).toBeVisible();
}

test("a fresh instance asks for setup and ends with the first book", async ({
  page,
}) => {
  await createAccount(page);
  await expect(page.getByLabel("Password")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: /What is your first book/ }),
  ).toBeFocused();
  await expect(search(page)).toBeVisible();
  await expect(scan(page)).toBeVisible();
  await expect(ebooks(page)).toBeVisible();

  await page.getByRole("button", { name: "Find or add" }).click();
  const dialog = findWindow(page);
  await dialog
    .getByRole("combobox", { name: "Find or add" })
    .fill("9780140328721");
  await dialog
    .getByRole("option", { name: /Fantastic Mr. Fox/ })
    .first()
    .click();
  await dialog.getByRole("button", { name: "Add to your library" }).click();
  await expect(
    dialog.getByRole("heading", { name: /is in your library/ }),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("link", { name: "Open the library" }).click();
  await expect(page).toHaveURL(/\/library$/);
  await expect(
    page.getByRole("link", { name: /Fantastic Mr. Fox/ }),
  ).toHaveCount(1);
  await expect(waiting(page)).toHaveCount(0);
});

test("the first book can wait for later", async ({ page }) => {
  await createAccount(page);
  await page.getByRole("link", { name: "Later" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(waiting(page)).toBeVisible();
});

test("reloading after the account exists leads to Today", async ({ page }) => {
  await createAccount(page);
  await page.reload();
  await expect(page).toHaveURL(/\/today$/);
});

for (const path of ["/library", "/today", "/journal"]) {
  test(`${path} without a book offers three ways to begin`, async ({
    page,
    isMobile,
  }) => {
    await setupAdmin(page);
    await page.goto(path);
    await expect(waiting(page)).toBeVisible();
    await expect(scan(page)).toHaveAttribute(
      "href",
      "/settings/devices#phone-app",
    );
    await expect(ebooks(page)).toHaveAttribute(
      "href",
      "/settings/import-ebooks",
    );

    await search(page).focus();
    // Safari's Tab passes links by.
    if (!isMobile) {
      await page.keyboard.press("Tab");
      await expect(scan(page)).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(ebooks(page)).toBeFocused();
    }
    await search(page).press("Enter");
    await expect(findWindow(page)).toBeVisible();
  });
}

test("each way leads where it says", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/library");
  await scan(page).press("Enter");
  await expect(page).toHaveURL(/\/settings\/devices#phone-app$/);
  await expect(
    page.getByRole("region", { name: "Phone app" }),
  ).toBeInViewport();
  await page.goBack();
  await ebooks(page).press("Enter");
  await expect(page).toHaveURL(/\/settings\/import-ebooks$/);
});

test("the e-books that wait in the import folder are counted", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.route("**/api/v1/uploads/waiting", (route) =>
    route.fulfill({ json: { ebooks: 12, audiobooks: 0 } }),
  );
  await page.goto("/library");
  await expect(ebooks(page)).toContainText(
    "12 e-books are waiting in the import folder.",
  );
});

test("no way to begin is shown once there is a book", async ({ page }) => {
  await setupAdmin(page);
  await createBook(page, { title: "Dune", copy: {} });
  for (const path of ["/library", "/today", "/journal"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(waiting(page)).toHaveCount(0);
  }
});

test("a household that only borrows has begun as well", async ({ page }) => {
  await setupAdmin(page);
  const { id } = await createBook(page, {
    title: "Momo",
    borrowedFrom: { name: "Anna" },
    borrowedOn: "2026-12-01",
  });
  await setStatus(page.request, id, "want");
  await page.goto("/library");
  await expect(waiting(page)).toBeVisible();
  for (const path of ["/today", "/journal"]) {
    await page.goto(path);
    await expect(
      page.getByRole("button", { name: "Start: Momo" }),
    ).toBeVisible();
    await expect(waiting(page)).toHaveCount(0);
  }
});

test("a member is offered an upload in place of the import folder", async ({
  page,
  browser,
  baseURL,
}) => {
  await setupAdmin(page);
  const member = await createMember(page);
  const memberContext = await browser.newContext({ baseURL });
  const memberPage = await memberContext.newPage();
  await memberPage.goto("/login");
  await memberPage.getByLabel("Email").fill(member.email);
  await memberPage.getByLabel("Password").fill(member.password);
  await memberPage.getByRole("button", { name: "Sign in" }).click();
  await expect(memberPage).toHaveURL(/\/today$/);
  await memberPage.goto("/library");

  await ebooks(memberPage).click();
  await expect(
    findWindow(memberPage).getByRole("option", { name: "Upload files" }),
  ).toBeVisible();
  await memberContext.close();
});

test("the old card's entry leaves the browser", async ({ page }) => {
  await setupAdmin(page);
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("library.gettingStarted", '{"hidden":true}');
  });
  await page.goto("/library");
  await expect(waiting(page)).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem("library.gettingStarted")),
  ).toBeNull();
});
