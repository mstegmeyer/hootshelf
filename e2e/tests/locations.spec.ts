import type { Page } from "@playwright/test";
import { createBook, createLocation } from "../catalogue.ts";
import { expect, setupAdmin, test } from "../fixtures.ts";
import { toasts } from "../toast.ts";

async function chooseFromMenu(page: Page, place: string, item: string) {
  await page.getByRole("button", { name: `More for ${place}` }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

test("creating, renaming, moving and deleting locations", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/locations");
  const tree = page.getByRole("list", { name: "Locations" });

  await page.getByRole("button", { name: "Add location" }).click();
  let dialog = page.getByRole("dialog", { name: "Add a location" });
  await expect(dialog.getByLabel("Name")).toBeFocused();
  await dialog.getByLabel("Name").fill("Home");
  await dialog.getByRole("button", { name: "Add" }).click();
  const rows = tree.getByRole("listitem");
  await expect(rows).toHaveText([/^Home/]);

  await chooseFromMenu(page, "Home", "Add a location inside");
  dialog = page.getByRole("dialog", { name: "Add a location inside Home" });
  await expect(dialog.getByLabel("Name")).toBeFocused();
  await dialog.getByLabel("Name").fill("Living room");
  await dialog.getByRole("button", { name: "Add" }).click();
  await expect(rows).toHaveText([/^Home/, /^Living room/]);

  await chooseFromMenu(page, "Living room", "Rename or move");
  dialog = page.getByRole("dialog", { name: "Edit Living room" });
  await dialog.getByLabel("Name").fill("Home");
  await dialog.getByLabel("Inside").selectOption("");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toContainText(
    "There is already a location with this name",
  );
  await dialog.getByLabel("Name").fill("Lounge");
  await dialog.getByLabel("Inside").selectOption({ label: "Home" });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(rows).toHaveText([/^Home/, /^Lounge/]);

  await page.getByRole("button", { name: "Add location" }).click();
  dialog = page.getByRole("dialog", { name: "Add a location" });
  await dialog.getByLabel("Name").fill("Lake house");
  await dialog.getByRole("button", { name: "Add" }).click();

  await chooseFromMenu(page, "Lounge", "Rename or move");
  dialog = page.getByRole("dialog", { name: "Edit Lounge" });
  await dialog.getByLabel("Inside").selectOption({ label: "Lake house" });
  await dialog.getByRole("button", { name: "Save" }).click();
  // Lounge now sits below Lake house in the tree.
  await expect(rows).toHaveText([/^Home/, /^Lake house/, /^Lounge/]);

  // Nothing to move and nothing to show without books.
  await page.getByRole("button", { name: "More for Home" }).click();
  await expect(
    page.getByRole("menuitem", { name: "Move all books…" }),
  ).toHaveCount(0);
  await expect(tree.getByRole("link")).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Delete location" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete Home?" });
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(
    page.getByRole("button", { name: "More for Home" }),
  ).toBeFocused();

  await chooseFromMenu(page, "Home", "Delete location");
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect(rows).toHaveText([/^Lake house/, /^Lounge/]);
});

test("a place added far down the list is scrolled to, with focus on its menu", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await setupAdmin(page);
  for (const name of [
    "Attic",
    "Bedroom",
    "Cellar",
    "Garage",
    "Hall",
    "Kitchen",
    "Lounge",
    "Nursery",
    "Office",
    "Pantry",
    "Study",
  ]) {
    await createLocation(page, name);
  }
  await page.goto("/locations");
  const tree = page.getByRole("list", { name: "Locations" });

  await page.getByRole("button", { name: "Add location" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a location" });
  await dialog.getByLabel("Name").fill("Workshop");
  await dialog.getByRole("button", { name: "Add" }).click();

  await expect(
    page.getByRole("button", { name: "More for Workshop" }),
  ).toBeFocused();
  await expect(
    tree.getByRole("listitem").filter({ hasText: "Workshop" }),
  ).toBeInViewport({ ratio: 1 });
});

test("a place opens its books and those of the places inside it", async ({
  page,
}) => {
  await setupAdmin(page);
  const home = await createLocation(page, "Home");
  const shelf = await createLocation(page, "Shelf", home.id);
  await createLocation(page, "Attic");
  await createBook(page, { title: "Dune", copy: { locationId: shelf.id } });
  await createBook(page, { title: "Momo", copy: {} });
  await page.goto("/locations");
  const tree = page.getByRole("list", { name: "Locations" });
  await expect(tree.getByRole("link", { name: /^Attic/ })).toHaveCount(0);

  await tree.getByRole("link", { name: "Home, 1 book" }).click();
  await expect(page).toHaveURL(`/library?location=${home.id}`);
  await expect(page.getByRole("link", { name: /Dune/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Momo/ })).toHaveCount(0);
});

test("deleting a location moves its books and locations to another", async ({
  page,
}) => {
  await setupAdmin(page);
  const home = await createLocation(page, "Home");
  const shelf = await createLocation(page, "Shelf", home.id);
  await createLocation(page, "Top board", shelf.id);
  const study = await createLocation(page, "Study", home.id);
  await createBook(page, { title: "Dune", copy: { locationId: shelf.id } });
  await createBook(page, { title: "Momo", copy: { locationId: shelf.id } });
  await page.goto("/locations");
  const tree = page.getByRole("list", { name: "Locations" });

  await chooseFromMenu(page, "Shelf", "Delete location");
  const dialog = page.getByRole("dialog", { name: "Delete Shelf?" });
  const target = dialog.getByLabel("Move its 2 books and 1 location to");
  await expect(target).toBeFocused();
  // It starts at the parent and offers neither the shelf nor what is inside.
  await expect(target).toHaveValue(home.id);
  await expect(target.getByRole("option")).toHaveText([
    "No location",
    "Home",
    "Home › Study",
  ]);
  await target.selectOption({ label: "Home › Study" });
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(toasts(page)).toContainText("Shelf deleted.");
  await expect(tree.getByRole("listitem")).toHaveText([
    /^Home/,
    /^Study/,
    /^Top board/,
  ]);

  await page.goto(`/library?location=${study.id}`);
  await expect(page.getByRole("link", { name: /Dune/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Momo/ })).toBeVisible();
});

test("moving all books of a location at once", async ({ page }) => {
  await setupAdmin(page);
  const home = await createLocation(page, "Home");
  const shelf = await createLocation(page, "Shelf", home.id);
  const attic = await createLocation(page, "Attic", home.id);
  await createBook(page, { title: "Dune", copy: { locationId: shelf.id } });
  await createBook(page, { title: "Momo", copy: { locationId: shelf.id } });
  await page.goto("/locations");
  const tree = page.getByRole("list", { name: "Locations" });

  await chooseFromMenu(page, "Shelf", "Move all books…");
  const dialog = page.getByRole("dialog", { name: "Move the books in Shelf" });
  await expect(dialog.getByLabel("Move to")).toBeFocused();
  await dialog.getByLabel("Move to").selectOption({ label: "Home › Attic" });
  await dialog.getByRole("button", { name: "Move" }).click();
  await expect(toasts(page)).toContainText("2 copies moved.");
  await expect(tree.getByRole("listitem")).toHaveText([
    /^Home2$/,
    /^Shelf0$/,
    /^Attic2$/,
  ]);

  await page.goto(`/library?location=${attic.id}`);
  await expect(page.getByRole("link", { name: /Dune/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Momo/ })).toBeVisible();
});
