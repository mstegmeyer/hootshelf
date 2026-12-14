import { createBook, createLocation } from "../catalogue.ts";
import { expect, setupAdmin, test } from "../fixtures.ts";
import { toasts } from "../toast.ts";

test("creating, renaming, moving and deleting locations", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/locations");
  const tree = page.getByRole("list", { name: "Locations" });

  await page.getByRole("button", { name: "Add location" }).click();
  let dialog = page.getByRole("dialog", { name: "Add a location" });
  await expect(dialog.getByLabel("Name")).toBeFocused();
  await dialog.getByLabel("Name").fill("Home");
  await dialog.getByRole("button", { name: "Add" }).click();
  await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();

  await page.getByRole("button", { name: "Add a location inside" }).click();
  dialog = page.getByRole("dialog", { name: "Add a location inside Home" });
  await dialog.getByLabel("Name").fill("Living room");
  await dialog.getByRole("button", { name: "Add" }).click();
  await expect(
    page.getByRole("heading", { name: "Living room" }),
  ).toBeVisible();

  const panel = page.getByRole("region", { name: "Living room" });
  await panel.getByLabel("Name").fill("Lounge");
  await panel.getByRole("button", { name: "Save" }).click();
  await expect(tree.getByRole("button", { name: /^Lounge/ })).toBeVisible();

  await page.getByRole("button", { name: "Add location" }).click();
  dialog = page.getByRole("dialog", { name: "Add a location" });
  await dialog.getByLabel("Name").fill("Lake house");
  await dialog.getByRole("button", { name: "Add" }).click();

  await tree.getByRole("button", { name: /^Lounge/ }).click();
  const lounge = page.getByRole("region", { name: "Lounge" });
  await lounge.getByLabel("Inside").selectOption({ label: "Lake house" });
  await lounge.getByRole("button", { name: "Save" }).click();
  // Lounge now sits below Lake house in the tree.
  await expect(tree.getByRole("button")).toHaveText([
    /^Home/,
    /^Lake house/,
    /^Lounge/,
  ]);

  await tree.getByRole("button", { name: /^Home/ }).click();
  await page
    .getByRole("region", { name: "Home" })
    .getByRole("button", { name: "Delete location" })
    .click();
  const confirm = page.getByRole("dialog", { name: "Delete Home?" });
  // The dialog's close button is labelled "Cancel" too.
  await confirm.getByRole("button", { name: "Cancel" }).last().click();
  await expect(tree.getByRole("button", { name: /^Home/ })).toBeVisible();

  await page
    .getByRole("region", { name: "Home" })
    .getByRole("button", { name: "Delete location" })
    .click();
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect(tree.getByRole("button", { name: /^Home/ })).toHaveCount(0);
  await expect(tree.getByRole("button", { name: /^Lake house/ })).toBeVisible();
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

  await tree.getByRole("button", { name: /^Shelf/ }).click();
  await page
    .getByRole("region", { name: "Shelf" })
    .getByRole("button", { name: "Delete location" })
    .click();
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
  await expect(tree.getByRole("button")).toHaveText([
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

  await tree.getByRole("button", { name: /^Shelf/ }).click();
  const panel = page.getByRole("region", { name: "Shelf" });
  await expect(panel.getByRole("link", { name: "Show 2 books" })).toBeVisible();
  await panel.getByRole("button", { name: "Move all books…" }).click();
  const dialog = page.getByRole("dialog", { name: "Move the books in Shelf" });
  await expect(dialog.getByLabel("Move to")).toBeFocused();
  await dialog.getByLabel("Move to").selectOption({ label: "Home › Attic" });
  await dialog.getByRole("button", { name: "Move" }).click();
  await expect(toasts(page)).toContainText("2 copies moved.");
  await expect(tree.getByRole("button", { name: /^Shelf/ })).toHaveText(/0$/);
  await expect(tree.getByRole("button", { name: /^Attic/ })).toHaveText(/2$/);

  await page.goto(`/library?location=${attic.id}`);
  await expect(page.getByRole("link", { name: /Dune/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Momo/ })).toBeVisible();
});
