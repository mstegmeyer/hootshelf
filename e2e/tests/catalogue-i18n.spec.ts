import { createBook, createLocation } from "../catalogue.ts";
import { expect, setupAdmin, test } from "../fixtures.ts";

test("the library and a book page in German", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("language", "de"));
  await setupAdmin(page);
  const home = await createLocation(page, "Wohnung");
  await createBook(page, {
    title: "Momo",
    authors: ["Michael Ende"],
    pageCount: 304,
    language: "de",
    copy: { locationId: home.id, format: "hardcover" },
  });
  await page.goto("/library");

  await expect(page.getByRole("heading", { name: "Bibliothek" })).toBeVisible();
  await expect(page.getByText("1 Buch", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Finden oder hinzufügen" }),
  ).toBeVisible();
  await expect(page.getByText("1 von 1 angezeigt")).toBeVisible();

  await page.getByRole("link", { name: /Momo/ }).click();
  const copies = page.getByRole("region", { name: "Exemplare und Dateien" });
  await expect(copies.getByText("Gebunden")).toBeVisible();
  await expect(
    copies.getByRole("button", {
      name: "Steht in Wohnung. Verschiebt das Buch.",
    }),
  ).toBeVisible();
  await copies.getByRole("button", { name: "Mehr zu Gebunden" }).click();
  await expect(
    page.getByRole("menuitem", { name: "Dieses Exemplar entfernen" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByText("304 Seiten", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Deutsch", { exact: true }).first(),
  ).toBeVisible();
});
