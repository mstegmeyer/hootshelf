import { createBook } from "../catalogue.ts";
import {
  admin,
  expect,
  find,
  openAccountMenu,
  setupAdmin,
  test,
} from "../fixtures.ts";
import { toasts } from "../toast.ts";

test("signing out and in again", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/library");

  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/library");
  await expect(page).toHaveURL(/\/login\?redirect=%2Flibrary$/);

  await page.getByLabel("Email").fill(admin.email);
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "The email or password is incorrect.",
  );

  await page.getByLabel("Password").fill(admin.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/library$/);
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
});

test("a failed sign-out says so and keeps the person signed in", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  await page.evaluate(() => localStorage.setItem("player.looking.b1", "none"));
  await page.route("**/api/v1/session", (route) =>
    route.request().method() === "DELETE"
      ? route.fulfill({ status: 503 })
      : route.continue(),
  );

  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Sign out" }).click();

  await expect(toasts(page)).toContainText(
    "Signing out failed. You are still signed in.",
  );
  await expect(page).toHaveURL(/\/library$/);
  expect(
    await page.evaluate(() => localStorage.getItem("player.looking.b1")),
  ).toBe("none");
});

test("the sign-in page says who resets a forgotten password", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByText(
      "Forgot your password? Ask the person who manages this library to reset it.",
    ),
  ).toBeVisible();
});

test("the next person does not get the last one's library search", async ({
  page,
}) => {
  await setupAdmin(page);
  await createBook(page, {
    title: "Dune",
    authors: ["Frank Herbert"],
    copy: {},
  });
  await page.goto("/library?q=divorce");
  await expect(page.getByText("divorce").first()).toBeVisible();

  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await page.getByLabel("Email").fill(admin.email);
  await page.getByLabel("Password").fill(admin.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/login/);

  // From the settings a book's page knows no way back but the library's.
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings/);
  await find(page, "Dune");
  await page.getByRole("option", { name: /Dune/ }).first().click();
  await expect(
    page.getByRole("main").getByRole("link", { name: "Library" }),
  ).toHaveAttribute("href", "/library");
});
