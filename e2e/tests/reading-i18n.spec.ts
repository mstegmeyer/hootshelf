import type { Page } from "@playwright/test";
import { createBook } from "../catalogue.ts";
import { expect, setupAdmin, test } from "../fixtures.ts";
import { dragEdge, statusButton } from "../reading.ts";

/** Opens a book on its page in German and starts to read it. */
async function startReading(page: Page, title: string, pageCount: number) {
  await page.addInitScript(() => localStorage.setItem("language", "de"));
  await setupAdmin(page);
  const book = await createBook(page, { title, pageCount, copy: {} });
  await page.goto(`/books/${book.id}`);
  const card = page.getByRole("main");
  await statusButton(page).click();
  await page.getByRole("menuitemradio", { name: "Lese ich" }).click();
  await expect(card).toContainText(`Seite 0 von ${pageCount}`);
  return card;
}

test("reading on the book page in German", async ({ page }) => {
  const card = await startReading(page, "Momo", 304);
  const bar = card.getByRole("slider", { name: "Seite: Momo", exact: true });
  await expect(bar).toHaveAttribute("aria-valuetext", "Seite 0 von 304");

  await card.getByRole("button", { name: "Ich bin auf Seite: 0" }).click();
  await page.keyboard.type("76");
  await page.keyboard.press("Enter");
  await expect(card.getByRole("button", { name: "Gespeichert" })).toBeVisible();
  await expect(bar).toHaveAttribute("aria-valuetext", "Seite 76 von 304");
  await card.getByRole("button", { name: "Rückgängig", exact: true }).click();
  await expect(bar).toHaveAttribute("aria-valuetext", "Seite 0 von 304");

  await card.getByRole("button", { name: "Fortschritt eintragen" }).click();
  const dialog = page.getByRole("dialog", { name: "Fortschritt eintragen" });
  await dialog.getByLabel("Ich bin auf Seite").fill("76");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(card).toContainText("Seite 76 von 304");
  await expect(card).toContainText("25 %");
});

test("a page that could not be saved in German", async ({ page }) => {
  const card = await startReading(page, "Momo", 304);
  await page.route("**/api/v1/reading/books/*/progress", (route) =>
    route.abort(),
  );
  await dragEdge(card.getByRole("slider"), 0.25);
  await expect(
    card.getByRole("button", { name: "Erneut versuchen" }),
  ).toBeVisible();
  await expect(card.getByRole("alert")).toHaveText(
    "Der Server ist nicht erreichbar.",
  );
});

test("a page beyond the book's length in German", async ({ page }) => {
  const card = await startReading(page, "Dune", 896);
  const beyond =
    "Das Buch hat 896 Seiten. Hat deine Ausgabe mehr, ändere die Seitenzahl unter „Angaben bearbeiten“.";
  await card.getByRole("button", { name: "Ich bin auf Seite: 0" }).click();
  await page.keyboard.type("9999");
  await page.keyboard.press("Enter");
  await expect(card.getByRole("alert")).toHaveText(beyond);
  await page.keyboard.press("Escape");

  await card.getByRole("button", { name: "Fortschritt eintragen" }).click();
  const dialog = page.getByRole("dialog", { name: "Fortschritt eintragen" });
  await dialog.getByLabel("Ich bin auf Seite").fill("9999");
  await page.keyboard.press("Enter");
  await expect(dialog.getByText(beyond)).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Speichern" }),
  ).toBeDisabled();
});
