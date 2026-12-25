import { expect } from "@playwright/test";
import { setupAdmin, test } from "../fixtures.ts";

test.describe("catalogue settings without environment key", () => {
  test.use({
    instanceEnv: {
      GOOGLE_BOOKS_API_KEY: "",
      DNB_COVERS_URL: "",
    },
  });

  test("catalogues can be sorted and switched with the keyboard alone", async ({
    page,
  }) => {
    await setupAdmin(page);
    await page.goto("/settings/catalogues");
    const items = page
      .getByRole("region", { name: "Order" })
      .getByRole("listitem");
    const name = "Deutsche Nationalbibliothek (DNB)";
    const up = page.getByRole("button", { name: `Move ${name} up` });
    const down = page.getByRole("button", { name: `Move ${name} down` });
    await expect(items.nth(2)).toContainText(name);

    await up.focus();
    await page.keyboard.press("Enter");
    await expect(items.nth(1)).toContainText(name);
    await expect(up).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(items.nth(0)).toContainText(name);
    // At the top the button stays where the focus is.
    await expect(up).toBeFocused();
    await expect(up).toBeDisabled();

    await down.focus();
    await page.keyboard.press("Enter");
    await expect(items.nth(1)).toContainText(name);
    await expect(down).toBeFocused();

    for (const toggle of [
      page.getByRole("switch", { name: `Use ${name}` }),
      page.getByRole("switch", { name: "National catalogue first" }),
      page.getByRole("switch", { name: "Use DNB covers" }),
    ]) {
      const before = await toggle.getAttribute("aria-checked");
      await toggle.focus();
      await page.keyboard.press("Space");
      await expect(toggle).not.toHaveAttribute("aria-checked", before ?? "");
      await expect(toggle).toBeFocused();
    }
  });

  test("admin can add a Google Books key, reorder catalogues, and run a test", async ({
    page,
  }) => {
    await setupAdmin(page);
    await page.goto("/settings/catalogues");

    await expect(
      page.getByRole("heading", { name: "Book catalogues", level: 1 }),
    ).toBeVisible();
    // The badge leads to the section where the key is entered.
    await page.getByRole("link", { name: "Needs a key" }).click();
    await expect(page).toHaveURL(/#google-books-key$/);
    await expect(
      page.getByRole("region", { name: "Google Books API key" }),
    ).toBeInViewport();

    // Save a Google Books API key in the browser; Google Books test runs automatically.
    await page
      .getByRole("textbox", { name: "API key" })
      .fill("AIzaSyBrowserKey9876");
    await page.getByRole("button", { name: "Save key" }).click();
    await expect(
      page.getByText("Saved in the database (ending in …9876)."),
    ).toBeVisible();
    await expect(page.getByText("Needs a key")).toHaveCount(0);
    await expect(
      page
        .getByRole("region", { name: "Google Books API key" })
        .getByText(/OK · \d+ ms/),
    ).toBeVisible();

    // Move DNB up and confirm order persists after reload.
    await page
      .getByRole("button", {
        name: "Move Deutsche Nationalbibliothek (DNB) up",
      })
      .click();
    await page.reload();
    const items = page
      .getByRole("region", { name: "Order" })
      .getByRole("listitem");
    await expect(items.nth(1)).toContainText("Deutsche Nationalbibliothek");

    // Run catalogue test and check results appear.
    await page.getByRole("button", { name: "Test catalogues" }).click();
    await expect(page.getByText(/Tested with ISBN/)).toBeVisible();
    for (const name of [
      "Bibliothèque nationale de France (BnF)",
      "Biblioteca Nacional de España (BNE)",
    ]) {
      await expect(
        items.filter({ hasText: name }).getByText(/OK · \d+ ms/),
      ).toBeVisible();
    }
  });
});

test("shows environment-configured key and DNB covers as read-only", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/catalogues");

  await expect(
    page.getByText(
      "Set in the environment (GOOGLE_BOOKS_API_KEY, ending in …stub).",
    ),
  ).toBeVisible();
  await expect(
    page.getByText("Set in the environment (DNB_COVERS_URL)."),
  ).toBeVisible();
  await expect(
    page.getByRole("switch", { name: "Use DNB covers" }),
  ).toBeDisabled();
});
