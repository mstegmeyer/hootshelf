import { expect, type Locator, type Page } from "@playwright/test";

// The pickers of places, genres, languages and people, and the library's
// filters: a popover, at phone width a sheet.

/**
 * Chooses in the open picker. A place inside others is given with the way to
 * it, which is unfolded first.
 */
export async function pick(page: Page, ...path: string[]) {
  const row = (name: string) =>
    page
      .getByRole("treeitem", { name, exact: true })
      .or(page.getByRole("option", { name, exact: true }))
      // A genre or language used most stands twice.
      .last();
  for (const name of path.slice(0, -1)) {
    await expect(row(name)).toBeVisible();
    const show = page.getByRole("button", {
      name: `Show what is in ${name}`,
      exact: true,
    });
    if (await show.isVisible()) await show.click();
  }
  await row(path.at(-1) ?? "").click();
}

export async function choose(field: Locator, ...path: string[]) {
  await field.click();
  await pick(field.page(), ...path);
}

export async function openFilters(page: Page) {
  await page.getByRole("button", { name: "Filter", exact: true }).click();
  return page.getByRole("dialog", { name: "Filter" });
}

/** Through the panel's wide button, whatever it says. */
export async function closeFilters(page: Page) {
  const panel = page.getByRole("dialog", { name: "Filter" });
  await panel
    .getByRole("button", { name: /^(Show \d+ books?|Done|No books fit)$/ })
    .click();
  await expect(panel).toBeHidden();
}

export async function filterByPlace(page: Page, ...path: string[]) {
  await openFilters(page);
  await pick(page, ...path);
  await closeFilters(page);
}

export async function filterByGenre(page: Page, genre: string) {
  const panel = await openFilters(page);
  await panel.getByRole("button", { name: /^Genre/ }).click();
  await pick(page, genre);
  await closeFilters(page);
}
