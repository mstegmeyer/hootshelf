import { createBook, createLocation } from "../catalogue.ts";
import { admin, createMember, expect, setupAdmin, test } from "../fixtures.ts";

const steps = {
  people: "Add the people you live with",
  places: "Create your rooms and shelves",
  books: "Add your first books",
  phone: "Get the phone app to scan barcodes",
};

test("a fresh instance asks for setup and then opens the empty library", async ({
  page,
}) => {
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

  await expect(page).toHaveURL(/\/today$/);
  await page.goto("/library");
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  await expect(page.getByText("Your library is empty.")).toBeVisible();
  await expect(
    page.getByText(
      "Type an ISBN, search by title, or scan barcodes with the phone app.",
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Add your first book", exact: true }),
  ).toBeVisible();
});

test("the first steps guide a new household and check themselves off", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library");

  const card = page.getByRole("region", { name: "Get started" });
  for (const title of Object.values(steps)) {
    const role = title === steps.books ? "button" : "link";
    await expect(card.getByRole(role, { name: title })).toBeVisible();
  }
  // Nothing to filter, sort or view differently without a book.
  await expect(page.getByRole("button", { name: /^Sort/ })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "List", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Filter", exact: true }),
  ).toHaveCount(0);

  for (const [step, href] of [
    ["people", "/settings/household"],
    ["phone", "/settings/devices#phone-app"],
  ] as const) {
    await expect(card.getByRole("link", { name: steps[step] })).toHaveAttribute(
      "href",
      href,
    );
  }
  await card.getByRole("link", { name: steps.places }).click();
  await expect(page).toHaveURL(/\/library\?view=shelves$/);
  await page.goBack();
  await card.getByRole("button", { name: steps.books }).click();
  await expect(page.getByRole("dialog", { name: "Find or add" })).toBeVisible();
  await page.keyboard.press("Escape");

  await createMember(page);
  await createLocation(page, "Living room");
  await createBook(page, { title: "Dune", copy: {} });
  await page.reload();

  for (const step of ["people", "places", "books"] as const) {
    const role = step === "books" ? "button" : "link";
    await expect(
      card.getByRole(role, { name: `${steps[step]} (Done)` }),
    ).toBeVisible();
  }
  await expect(
    card.getByRole("link", { name: steps.phone }),
  ).not.toHaveAccessibleName(/Done/);
  await expect(page.getByRole("button", { name: /^Sort/ })).toBeVisible();

  await card.getByRole("link", { name: steps.phone }).click();
  await expect(page).toHaveURL(/\/settings\/devices#phone-app$/);
  await expect(
    page.getByRole("region", { name: "Phone app" }),
  ).toBeInViewport();
  await page.goto("/library");
  await expect(page.getByRole("link", { name: /Dune/ })).toBeVisible();
  await expect(card).toHaveCount(0);
});

test("the first steps can be hidden for good", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/library");

  const card = page.getByRole("region", { name: "Get started" });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Hide" }).click();
  await expect(card).toHaveCount(0);

  await page.reload();
  await expect(page.getByText("Your library is empty.")).toBeVisible();
  await expect(card).toHaveCount(0);
});

test("a household set up before the first visit sees no first steps", async ({
  page,
}) => {
  await setupAdmin(page);
  await createMember(page);
  const room = await createLocation(page, "Living room");
  await createBook(page, { title: "Dune", copy: { locationId: room.id } });
  await page.goto("/library");

  await expect(page.getByRole("link", { name: /Dune/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Sort/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Get started" })).toHaveCount(
    0,
  );
});

test("a member is not asked to add people", async ({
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

  const card = memberPage.getByRole("region", { name: "Get started" });
  await expect(card.getByRole("link", { name: steps.places })).toBeVisible();
  await expect(card.getByRole("link", { name: steps.people })).toHaveCount(0);
  await memberContext.close();
});
