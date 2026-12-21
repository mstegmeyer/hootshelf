import { createBook } from "../catalogue.ts";
import { expect, setupAdmin, test } from "../fixtures.ts";
import { expectLabelsFit } from "../reading.ts";

test("reading on the book page in German", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("language", "de"));
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Momo",
    pageCount: 304,
    copy: {},
  });
  await page.goto(`/books/${book.id}`);

  const card = page.getByRole("region", { name: "Lesefortschritt" });
  await card.getByRole("button", { name: "Lese ich" }).click();
  await expect(card).toContainText("Noch kein Fortschritt eingetragen");

  await card.getByRole("button", { name: "Fortschritt eintragen" }).click();
  const dialog = page.getByRole("dialog", { name: "Fortschritt eintragen" });
  await dialog.getByLabel("Ich bin auf Seite").fill("76");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(card).toContainText("Seite 76 von 304");
  await expect(card).toContainText("25 %");
});

test("every status shows its name in German", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("language", "de"));
  await setupAdmin(page);
  const book = await createBook(page, { title: "Momo", copy: {} });
  await page.goto(`/books/${book.id}`);

  await expectLabelsFit(page.getByRole("group", { name: "Lesestatus" }), [
    "Will ich lesen",
    "Lese ich",
    "Gelesen",
    /Abge.?brochen/,
  ]);
});

test("a page beyond the book's length in German", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("language", "de"));
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Dune",
    pageCount: 896,
    copy: {},
  });
  await page.goto(`/books/${book.id}`);

  const card = page.getByRole("region", { name: "Lesefortschritt" });
  await card.getByRole("button", { name: "Lese ich" }).click();
  await card.getByRole("button", { name: "Fortschritt eintragen" }).click();
  const dialog = page.getByRole("dialog", { name: "Fortschritt eintragen" });
  await dialog.getByLabel("Ich bin auf Seite").fill("9999");
  await page.keyboard.press("Enter");
  await expect(
    dialog.getByText(
      "Das Buch hat 896 Seiten. Hat deine Ausgabe mehr, ändere die Seitenzahl unter „Angaben bearbeiten“.",
    ),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Speichern" }),
  ).toBeDisabled();
});
