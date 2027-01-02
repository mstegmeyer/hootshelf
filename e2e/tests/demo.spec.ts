import { expect, test } from "../fixtures.ts";

test.use({ instanceEnv: { DEMO: "on" } });

test("offers the demo accounts on the sign-in page", async ({ page }) => {
  await page.goto("/login");
  await expect(
    page.getByRole("heading", { name: "Try the demo" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /^Sign in as/ })).toHaveText([
    /Mara.*Admin/,
    /Ben.*English/,
    /Theo.*Deutsch/,
    /Léa.*Français/,
    /Lucía.*Español/,
    /Giulia.*Italiano/,
    /Sanne.*Nederlands/,
  ]);
  await expect(page.getByText(/^Forgot your password\?/)).toBeVisible();

  await page.getByRole("button", { name: "Sign in as Ben" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await page.goto("/library");
  await expect(page.getByText("Dune").first()).toBeVisible();
});

test("shows the demo accounts without scrolling, beside the form on a wide screen", async ({
  page,
}, { project }) => {
  await page.goto("/login");
  const last = page.getByRole("button", { name: "Sign in as Sanne" });
  await expect(last).toBeInViewport({ ratio: 1 });
  const demo = await last.boundingBox();
  const email = await page.getByLabel("Email").boundingBox();
  if (!demo || !email) throw new Error("Nothing to compare");
  if (project.name === "phone") {
    expect(demo.y + demo.height).toBeLessThan(email.y);
  } else {
    expect(demo.x + demo.width).toBeLessThan(email.x);
    await expect(
      page.getByRole("button", { name: "Sign in", exact: true }),
    ).toBeInViewport({ ratio: 1 });
  }
});

test("says why a demo sign-in failed next to the demo accounts", async ({
  page,
}) => {
  await page.goto("/login");
  await page.route("**/api/v1/session", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );
  await page.getByRole("button", { name: "Sign in as Ben" }).click();
  await expect(
    page.getByRole("region", { name: "Try the demo" }).getByRole("alert"),
  ).toBeVisible();
});

test("links to the waiting list for a hosted Hootshelf", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: "Join the waiting list" }),
  ).toHaveAttribute("href", "https://hootshelf.com/#waitlist");
});

test("explains that a demo password cannot change", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign in as Ben" }).click();
  await expect(page).toHaveURL(/\/today$/);
  // Leaving while the app is still on its way to the library cancels the load in WebKit.
  await page.goto("/library");
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  await page.goto("/settings/account");
  const password = page.getByRole("region", { name: "Password" });
  await password.getByRole("button", { name: "Change" }).click();
  await password.getByLabel("Current password").fill("hootshelf");
  await password.getByLabel("New password").fill("another-one-1");
  await password.getByRole("button", { name: "Save" }).click();
  await expect(password.getByRole("alert")).toHaveText(
    "Demo accounts cannot be changed. Add an account of your own to try this.",
  );
});

test("has a person for each language, and keeps a visitor's choice in the browser", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign in as Theo" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await page.goto("/library");
  await expect(page.getByRole("heading", { name: "Bibliothek" })).toBeVisible();

  await page.goto("/settings/account");
  await page
    .getByRole("combobox", { name: "Sprache" })
    .selectOption("Italiano");
  await expect(page.getByRole("combobox", { name: "Lingua" })).toHaveValue(
    "it",
  );
  await page.goto("/library");
  await expect(page.getByRole("heading", { name: "Biblioteca" })).toBeVisible();

  const session = await page.request.get("/api/v1/session");
  expect((await session.json()).user.language).toBe("de");
  await page.getByRole("button", { name: /^Account/ }).click();
  await page.getByRole("menuitem", { name: "Esci" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("keeps the language new users start with", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign in as Mara" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await page.goto("/library");
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  await page.goto("/settings/users");
  await expect(
    page.getByRole("combobox", { name: "Language for new people" }),
  ).toBeDisabled();
  await expect(
    page.getByText("This cannot be changed in the demo."),
  ).toBeVisible();
});

test("shows wishlist links as on, and nobody can turn them off", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign in as Mara" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await page.goto("/library");
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  await page.goto("/settings/users");
  await expect(
    page.getByText("Sharing settings cannot be changed in the demo."),
  ).toBeVisible();
  await expect(page.getByRole("switch")).toBeChecked();
  await expect(page.getByRole("switch")).toBeDisabled();
});

test("shows the demo library without the ways to begin", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign in as Mara" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await page.goto("/library");
  await expect(page.getByText("Dune").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Sort/ })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Your shelves are waiting" }),
  ).toHaveCount(0);
});

test("shows Mara in the middle of an audiobook", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign in as Mara" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await page.goto("/library");
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  await page.goto("/today");
  const stage = page.getByRole("region", { name: "Books you are reading" });
  await expect(
    stage.getByRole("heading", { name: "Aesop's Fables" }),
  ).toBeVisible();
  await expect(
    stage.getByRole("button", { name: "Continue listening" }),
  ).toBeVisible();
});

test("says what a demo account cannot connect", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign in as Ben" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await page.goto("/library");
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  await page.goto("/settings/devices");
  await page.getByRole("button", { name: /^An e-reader/ }).click();
  const card = page.getByRole("region", { name: "E-readers" });
  await expect(card).toContainText("Demo accounts cannot make passwords.");
  await expect(
    card.getByRole("button", { name: "Make a password" }),
  ).toHaveAttribute("aria-disabled", "true");
});
