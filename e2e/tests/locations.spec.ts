import type { Page } from "@playwright/test";
import { createBook, createLocation } from "../catalogue.ts";
import { expect, setupAdmin, test } from "../fixtures.ts";
import { choose, pick } from "../pick.ts";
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
  await choose(
    dialog.getByLabel("Inside"),
    "Nothing, it is a place of its own",
  );
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toContainText(
    "There is already a place with this name",
  );
  await dialog.getByLabel("Name").fill("Lounge");
  await choose(dialog.getByLabel("Inside"), "Home");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(rows).toHaveText([/^Home/, /^Lounge/]);

  await page.getByRole("button", { name: "Add location" }).click();
  dialog = page.getByRole("dialog", { name: "Add a location" });
  await dialog.getByLabel("Name").fill("Lake house");
  await dialog.getByRole("button", { name: "Add" }).click();

  await chooseFromMenu(page, "Lounge", "Rename or move");
  dialog = page.getByRole("dialog", { name: "Edit Lounge" });
  await choose(dialog.getByLabel("Inside"), "Lake house");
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
  const target = dialog.getByLabel("Move its 2 books and 1 place to");
  await expect(target).toBeFocused();
  // It starts at the parent and offers neither the shelf nor what is inside.
  await expect(target).toHaveText("Home");
  await target.click();
  await expect(page.getByRole("treeitem")).toHaveText([
    "Without a place",
    "Home",
    "Study",
  ]);
  await pick(page, "Study");
  await expect(target).toHaveText(/^Study\s*Home$/);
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
  await choose(dialog.getByLabel("Move to"), "Home", "Attic");
  await dialog.getByRole("button", { name: "Move", exact: true }).click();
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

test("the tree of places folds and is searched with the keyboard", async ({
  page,
}) => {
  await setupAdmin(page);
  const home = await createLocation(page, "Home");
  const study = await createLocation(page, "Study", home.id);
  await createLocation(page, "Top shelf", study.id);
  await createLocation(page, "Cellar");
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("menuitem", { name: "Add a copy" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a copy" });
  const field = dialog.getByLabel("Place");

  await field.click();
  const search = page.getByRole("combobox", { name: "Find or add a place" });
  await search.click();
  const places = page.getByRole("treeitem");
  await expect(places).toHaveText(["Without a place", "Home", "Cellar"]);
  // Down to Home, open it, down to Study, open and close it again.
  for (const key of ["ArrowDown", "ArrowRight"]) await search.press(key);
  await expect(places).toHaveText([
    "Without a place",
    "Home",
    "Study",
    "Cellar",
  ]);
  for (const key of ["ArrowDown", "ArrowRight", "ArrowLeft"]) {
    await search.press(key);
  }
  await expect(places).toHaveCount(4);

  await search.fill("top");
  await expect(places).toHaveText(["Home", "Study", "Top shelf", "Add “top”"]);
  await search.fill("nothing");
  await expect(places).toHaveText(["Add “nothing”"]);

  // Escape closes the list and nothing else.
  await search.press("Escape");
  await expect(search).toBeHidden();
  await expect(dialog).toBeVisible();
  await expect(field).toBeFocused();

  await field.click();
  await search.fill("shelf");
  await search.press("Enter");
  await expect(search).toBeHidden();
  await expect(field).toHaveText(/^Top shelf\s*Home › Study$/);
});

/** Keeps places from being made until the returned function is called. */
async function holdNewPlaces(page: Page) {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/locations", async (route) => {
    if (route.request().method() === "POST") await released;
    await route.continue();
  });
  return release;
}

async function startAttic(page: Page) {
  await setupAdmin(page);
  await createLocation(page, "Study");
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  const release = await holdNewPlaces(page);
  const dialog = page.getByRole("dialog", { name: "Add a copy" });
  const open = async () => {
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await page.getByRole("menuitem", { name: "Add a copy" }).click();
  };
  await open();
  await dialog.getByLabel("Location").click();
  const search = page.getByRole("combobox", { name: "Find or add a place" });
  await search.fill("Attic");
  const add = page.getByRole("treeitem", { name: "Add “Attic”" });
  await add.click();
  await expect(add).toHaveAttribute("aria-busy", "true");
  const places = async () => {
    const res = await page.request.get(`/api/v1/books/${book.id}`);
    const { copies } = await res.json();
    return copies.map((copy: { location: { path: string[] } | null }) =>
      copy.location?.path.at(-1),
    );
  };
  return { release, dialog, open, search, places };
}

test("another choice drops a place that is still being made", async ({
  page,
}) => {
  const { release, dialog, search, places } = await startAttic(page);
  await search.fill("");
  await pick(page, "Study");
  const made = page.waitForResponse(
    (res) => res.request().method() === "POST" && res.status() === 201,
  );
  release();
  await made;
  await dialog.getByRole("button", { name: "Add copy" }).click();
  await expect(dialog).toBeHidden();
  expect(await places()).toContain("Study");
  expect(await places()).not.toContain("Attic");
});

test("a place still being made stays with the window that asked for it", async ({
  page,
}) => {
  const { dialog, open, search, places } = await startAttic(page);
  await search.press("Escape");
  await dialog.getByRole("button", { name: "Close" }).click();
  await open();
  await choose(dialog.getByLabel("Location"), "Study");
  await dialog.getByRole("button", { name: "Add copy" }).click();
  await expect(dialog).toBeHidden();
  expect(await places()).toContain("Study");
});

test("saving right after Add waits for the new place", async ({ page }) => {
  const { release, dialog, search, places } = await startAttic(page);
  await search.press("Escape");
  await dialog.getByRole("button", { name: "Add copy" }).click();
  release();
  await expect(dialog).toBeHidden();
  expect(await places()).toContain("Attic");
});

test("a place that is made late changes nothing else about a new book", async ({
  page,
}) => {
  await setupAdmin(page);
  await createLocation(page, "Study");
  await page.goto("/library?add=true");
  const release = await holdNewPlaces(page);
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  const text = dialog.getByRole("searchbox", { name: "Title, author or ISBN" });
  await text.fill("9780140328721");
  await text.press("Enter");
  const place = dialog.getByLabel("Shelf");
  await place.click();
  const search = page.getByRole("combobox", { name: "Find or add a place" });
  await search.fill("Attic");
  await page.getByRole("treeitem", { name: "Add “Attic”" }).click();
  await search.press("Escape");
  const wish = dialog.getByRole("radio", { name: /reading list/i });
  await wish.check();
  const made = page.waitForResponse(
    (res) => res.request().method() === "POST" && res.status() === 201,
  );
  release();
  await made;
  await expect(place).toContainText("Attic");
  await expect(wish).toBeChecked();
});

test("the latest places are told apart, and a nested name can be used on top", async ({
  page,
}) => {
  await setupAdmin(page);
  const study = await createLocation(page, "Study");
  const cellar = await createLocation(page, "Cellar");
  const ids = [
    (await createLocation(page, "Shelf 1", study.id)).id,
    (await createLocation(page, "Shelf 1", cellar.id)).id,
  ];
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  await page.evaluate(
    (latest) =>
      localStorage.setItem("books.lastLocations", JSON.stringify(latest)),
    ids,
  );
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("menuitem", { name: "Add a copy" }).click();
  await page.getByRole("dialog").getByLabel("Location").click();
  await expect(
    page.getByRole("group", { name: "Used lately" }).getByRole("button"),
  ).toHaveCount(2);
  for (const name of ["Shelf 1, Study", "Shelf 1, Cellar"]) {
    await expect(page.getByRole("button", { name })).toBeVisible();
  }
  await page
    .getByRole("combobox", { name: "Find or add a place" })
    .fill("Shelf 1");
  await expect(
    page.getByRole("treeitem", { name: "Add “Shelf 1”", exact: true }),
  ).toBeVisible();
});
