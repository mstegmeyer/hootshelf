import type { Page } from "@playwright/test";
import { createBook, createCopy, createLocation } from "../catalogue.ts";
import { expect, setupAdmin, test } from "../fixtures.ts";
import { lendCopy } from "../loans.ts";
import { choose, pick } from "../pick.ts";
import { toasts } from "../toast.ts";

const shelf = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });

/** Dune in the study, and its second copy in the bedroom lent to Lena. */
async function seed(page: Page) {
  await setupAdmin(page);
  const bedroom = await createLocation(page, "Bedroom");
  const living = await createLocation(page, "Living room");
  const big = await createLocation(page, "Big shelf", living.id);
  const study = await createLocation(page, "Study");
  const dune = await createBook(page, {
    title: "Dune",
    pageCount: 600,
    copy: { locationId: study.id },
  });
  const both = await createCopy(page, dune.id, { locationId: bedroom.id });
  const second = both.copies.find(({ id }) => id !== dune.copies[0]?.id);
  await lendCopy(page, second?.id ?? "", { name: "Lena" });
  return { bedroom, living, big, study, dune, first: dune.copies[0]?.id };
}

test("books stand on their shelves, and a lent one leaves its gap", async ({
  page,
}) => {
  await seed(page);
  await page.goto("/library?view=shelves");

  await expect(
    shelf(page, "Study").getByRole("link", { name: "Dune" }),
  ).toBeVisible();
  await expect(shelf(page, "Bedroom")).toContainText("Lena has it");
  await expect(shelf(page, "Living room, Big shelf")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Living room", exact: true }),
  ).toBeVisible();

  // The choice takes the view out of the address and stays.
  await page.getByRole("button", { name: "Covers" }).click();
  await expect(page).toHaveURL(/\/library$/);
  await page.getByRole("button", { name: "Shelves" }).click();
  await page.reload();
  await expect(shelf(page, "Study")).toBeVisible();

  await shelf(page, "Study").getByRole("link", { name: "Dune" }).click();
  await expect(page).toHaveURL(/\/books\//);
});

test("a shelf of 800 books draws them as they are reached", async ({
  page,
}) => {
  test.slow();
  await setupAdmin(page);
  const study = await createLocation(page, "Study");
  const titles = Array.from(
    { length: 800 },
    (_, n) => `Book ${String(n + 1).padStart(3, "0")}`,
  );
  for (let at = 0; at < titles.length; at += 20) {
    await Promise.all(
      titles
        .slice(at, at + 20)
        .map((title) =>
          createBook(page, { title, copy: { locationId: study.id } }),
        ),
    );
  }
  await page.goto("/library?view=shelves");

  const books = page.getByRole("list", { name: "Study, 800 books" });
  const drawn = books.getByRole("link");
  await expect(drawn.first()).toBeVisible();
  expect(await drawn.count()).toBeLessThan(200);
  await expect(books.getByRole("listitem").first()).toHaveAttribute(
    "aria-setsize",
    "800",
  );

  await drawn.first().focus();
  await page.keyboard.press("End");
  const last = books.getByRole("link", { name: "Book 800" });
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport();
  await page.keyboard.press("ArrowLeft");
  await expect(books.getByRole("link", { name: "Book 799" })).toBeFocused();
});

/** Where each copy of the book stands, by its id. */
async function placesOf(page: Page, bookId: string) {
  const res = await page.request.get(`/api/v1/books/${bookId}`);
  const book: { copies: { id: string; location: { id: string } | null }[] } =
    await res.json();
  return Object.fromEntries(
    book.copies.map(({ id, location }) => [id, location?.id ?? null]),
  );
}

const spineOn = (page: Page, name: string) =>
  shelf(page, name).getByRole("link", { name: "Dune" });

async function centre(page: Page, name: string) {
  const box = await shelf(page, name).getByRole("list").boundingBox();
  if (!box) throw new Error(`no shelf ${name}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Drags the book's spine with the mouse, or with a finger that rests first. */
async function drag(page: Page, from: string, to: string, isMobile: boolean) {
  // It is there late and pushes the shelves down.
  await expect(page.getByRole("region", { name: "Get started" })).toBeVisible();
  const spine = spineOn(page, from);
  await spine.scrollIntoViewIfNeeded();
  const box = await spine.boundingBox();
  if (!box) throw new Error("no spine");
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const end = await centre(page, to);
  if (!isMobile) {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 5 });
    await page.mouse.up();
    return;
  }
  const finger = (point: { x: number; y: number }) => ({
    pointerType: "touch",
    pointerId: 7,
    button: 0,
    buttons: 1,
    clientX: point.x,
    clientY: point.y,
  });
  await spine.dispatchEvent("pointerdown", finger(start));
  // Longer than a finger rests before the book is lifted.
  await page.waitForTimeout(600);
  await page.locator("body").dispatchEvent("pointermove", finger(end));
  await page.locator("body").dispatchEvent("pointerup", finger(end));
}

test("dragging a spine moves that copy alone, and Undo brings it back", async ({
  page,
  isMobile,
}) => {
  await page.setViewportSize(
    isMobile ? { width: 402, height: 2400 } : { width: 1440, height: 1200 },
  );
  const { big, study, bedroom, dune, first } = await seed(page);
  await page.goto("/library?view=shelves");
  await expect(spineOn(page, "Study")).toBeVisible();

  await drag(page, "Study", "Living room, Big shelf", isMobile);
  await expect(spineOn(page, "Living room, Big shelf")).toBeVisible();
  await expect(
    page.getByText("Dune is now in Living room, Big shelf").first(),
  ).toBeVisible();
  // A drop opens no page.
  await expect(page).toHaveURL(/\/library/);
  await expect
    .poll(async () => (await placesOf(page, dune.id))[first ?? ""])
    .toBe(big.id);
  expect(Object.values(await placesOf(page, dune.id))).toContain(bedroom.id);

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(spineOn(page, "Study")).toBeVisible();
  await expect
    .poll(async () => (await placesOf(page, dune.id))[first ?? ""])
    .toBe(study.id);
});

test("a spine moves without dragging, and Undo says what happened since", async ({
  page,
}) => {
  const { big, bedroom, dune, first } = await seed(page);
  await page.goto("/library?view=shelves");

  await spineOn(page, "Study").focus();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("button", { name: "Move or open: Dune" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Move to…" }).click();
  const window = page.getByRole("dialog", { name: "Move to…" });
  await window
    .getByRole("button", { name: "Show what is in Living room" })
    .click();
  await window.getByRole("treeitem", { name: "Big shelf" }).click();
  await expect(spineOn(page, "Living room, Big shelf")).toBeFocused();
  await expect(page.getByText("Dune is now in").first()).toBeVisible();

  // Meanwhile somebody moves it on another device.
  const moved = await page.request.patch(
    `/api/v1/books/${dune.id}/copies/${first}`,
    { data: { locationId: bedroom.id } },
  );
  expect(moved.ok()).toBe(true);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(
    page.getByText("Dune was moved or deleted in the meantime.").first(),
  ).toBeVisible();
  expect((await placesOf(page, dune.id))[first ?? ""]).toBe(bedroom.id);
  expect(big.id).not.toBe(bedroom.id);
});

test("a refused move goes back and says why", async ({ page, isMobile }) => {
  await page.setViewportSize(
    isMobile ? { width: 402, height: 2400 } : { width: 1440, height: 1200 },
  );
  await seed(page);
  await page.route("**/copies/*", (route) =>
    route.fulfill({
      status: 409,
      json: { error: { code: "conflict", message: "No" } },
    }),
  );
  await page.goto("/library?view=shelves");
  await expect(spineOn(page, "Study")).toBeVisible();

  await drag(page, "Study", "Living room, Big shelf", isMobile);
  await expect(
    page.getByText("Dune could not be moved.").first(),
  ).toBeVisible();
  await expect(spineOn(page, "Study")).toBeVisible();
});

test("books chosen on the shelves move from the place that is filtered", async ({
  page,
}) => {
  const { study, big, bedroom, dune, first } = await seed(page);
  await createBook(page, { title: "Emma", copy: { locationId: study.id } });
  await page.goto(`/library?view=shelves&location=${study.id}`);
  await expect(shelf(page, "Study").getByRole("link")).toHaveCount(2);

  await page.getByRole("button", { name: "Select", exact: true }).click();
  const bar = page.getByRole("region", { name: "Selected books" });
  await bar.getByRole("button", { name: "All 2 shown" }).click();
  await expect(bar).toContainText("2 selected");
  // The choice stays when the view changes.
  await page.getByRole("button", { name: "Covers" }).click();
  await expect(bar).toContainText("2 selected");
  await page.getByRole("button", { name: "Shelves" }).click();
  await bar.getByRole("button", { name: "Move", exact: true }).click();
  await pick(page, "Without a place");

  await expect(
    page.getByText("2 books have no place now.").first(),
  ).toBeVisible();
  const places = await placesOf(page, dune.id);
  expect(places[first ?? ""]).toBeNull();
  expect(Object.values(places)).toContain(bedroom.id);
  expect(big.id).toBeTruthy();
});

/** Seeded, with Emma beside Dune in the study. */
async function seedTwo(page: Page) {
  const seeded = await seed(page);
  await createBook(page, {
    title: "Emma",
    copy: { locationId: seeded.study.id },
  });
  return seeded;
}

const held = (page: Page) => page.locator("body > [inert]");

/** Takes Dune's spine in the study with the mouse and holds it over a shelf. */
async function lift(page: Page, over: string) {
  await expect(page.getByRole("region", { name: "Get started" })).toBeVisible();
  const box = await spineOn(page, "Study").boundingBox();
  if (!box) throw new Error("no spine");
  const end = await centre(page, over);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 5 });
  await expect(held(page)).toHaveCount(1);
  return end;
}

test.describe("a drag with the mouse", () => {
  test.skip(({ isMobile }) => isMobile, "the mouse's own events");
  test.use({ viewport: { width: 1440, height: 1200 } });

  test("moves nothing when dropped on what lies over a shelf", async ({
    page,
  }) => {
    const { study, dune, first } = await seed(page);
    await page.goto("/library?view=shelves");
    const end = await lift(page, "Living room, Big shelf");
    await page.evaluate(({ x, y }) => {
      const over = document.createElement("div");
      over.style.cssText = `position:fixed;z-index:50;width:80px;height:40px;left:${x - 40}px;top:${y - 20}px`;
      document.body.append(over);
    }, end);
    await page.mouse.up();
    await expect(held(page)).toHaveCount(0);
    await expect(spineOn(page, "Study")).toBeVisible();
    expect((await placesOf(page, dune.id))[first ?? ""]).toBe(study.id);
  });

  test("is given up with Escape", async ({ page }) => {
    const { study, dune, first } = await seed(page);
    await page.goto("/library?view=shelves");
    await lift(page, "Living room, Big shelf");
    await page.keyboard.press("Escape");
    await expect(held(page)).toHaveCount(0);
    await page.mouse.up();
    await expect(spineOn(page, "Study")).toBeVisible();
    await expect(page).toHaveURL(/\/library/);
    expect((await placesOf(page, dune.id))[first ?? ""]).toBe(study.id);
  });

  test("ends when the copy is gone meanwhile", async ({ page }) => {
    const { dune, first } = await seed(page);
    await page.goto("/library?view=shelves");
    await lift(page, "Living room, Big shelf");
    const gone = await page.request.delete(
      `/api/v1/books/${dune.id}/copies/${first}`,
    );
    expect(gone.ok()).toBe(true);
    // Coming back to the window asks the server again.
    await page.evaluate(() =>
      window.dispatchEvent(new Event("visibilitychange")),
    );
    await expect(held(page)).toHaveCount(0);
    await page.mouse.up();
    await expect(page.getByText("Dune is now in")).toHaveCount(0);
  });
});

test.describe("with motion", () => {
  test.skip(({ isMobile }) => isMobile, "the mouse's own events");
  test.use({
    viewport: { width: 1440, height: 1200 },
    reducedMotion: "no-preference",
  });

  test("flies back from the shelf it came from", async ({ page }) => {
    await seed(page);
    await page.goto("/library?view=shelves");
    await lift(page, "Study");
    await page.evaluate(() => {
      new MutationObserver((changes) => {
        for (const node of changes.flatMap((c) => [...c.removedNodes])) {
          if (node instanceof HTMLElement && node.inert) {
            document.body.dataset.leftAt = node.style.translate;
          }
        }
      }).observe(document.body, { childList: true });
    });
    await page.mouse.up();
    await expect(page.locator("body")).toHaveAttribute("data-left-at", /^0px/);
  });
});

test("keys in the menu of a spine stay in the menu", async ({ page }) => {
  await seedTwo(page);
  await page.goto("/library?view=shelves");
  await spineOn(page, "Study").focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  for (const key of ["End", "Home", "ArrowRight"]) {
    await page.keyboard.press(key);
    await expect(menu).toBeVisible();
  }
});

test("moving out of the filtered place leaves the focus on its shelf", async ({
  page,
}) => {
  const { study } = await seedTwo(page);
  await page.goto(`/library?view=shelves&location=${study.id}`);
  await spineOn(page, "Study").focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Move to…" }).click();
  await page
    .getByRole("dialog", { name: "Move to…" })
    .getByRole("treeitem", { name: "Bedroom" })
    .click();
  const emma = shelf(page, "Study").getByRole("link", { name: "Emma" });
  await expect(emma).toBeFocused();
  await expect(spineOn(page, "Study")).toHaveCount(0);
});

test("a shelf under a room is named by its own name", async ({ page }) => {
  await seed(page);
  await page.goto("/library?view=shelves");
  const big = shelf(page, "Living room, Big shelf");
  await expect(big.getByText("Big shelf", { exact: true })).toBeVisible();
  await expect(
    big.getByRole("heading", { name: "Big shelf", exact: true }),
  ).toBeVisible();
});

test("a long shelf is found again as it was left", async ({
  page,
  isMobile,
}) => {
  await setupAdmin(page);
  const study = await createLocation(page, "Study");
  const titles = Array.from({ length: 90 }, (_, n) => `Book ${n + 10}`);
  for (let at = 0; at < titles.length; at += 20) {
    await Promise.all(
      titles
        .slice(at, at + 20)
        .map((title) =>
          createBook(page, { title, copy: { locationId: study.id } }),
        ),
    );
  }
  await page.goto("/library?view=shelves");
  const books = page.getByRole("list", { name: "Study, 90 books" });
  await expect(books).toHaveCSS("scrollbar-width", isMobile ? "none" : "thin");
  await books.getByRole("link").first().focus();
  await page.keyboard.press("End");
  const last = books.getByRole("link", { name: "Book 99" });
  await expect(last).toBeInViewport();
  await last.click();
  await expect(page).toHaveURL(/\/books\//);
  await page.goBack();
  await expect(last).toBeInViewport();
});

const moreFor = (page: Page, place: string) =>
  page.getByRole("button", { name: `More for ${place}`, exact: true });

async function placeMenu(page: Page, place: string, item: string) {
  await moreFor(page, place).click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, exact: true });

const nameField = (page: Page) =>
  page.getByRole("textbox", { name: /^(Name|Rename)/ });

const addPlace = (page: Page) =>
  page.getByRole("button", { name: "Add a place", exact: true });

async function typeName(page: Page, name: string) {
  await expect(nameField(page)).toBeFocused();
  await nameField(page).fill(name);
  await nameField(page).press("Enter");
}

test("places are added, renamed and moved where the books stand", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library?view=shelves");

  await addPlace(page).click();
  await expect(nameField(page)).toBeFocused();
  await nameField(page).press("Escape");
  await expect(nameField(page)).toHaveCount(0);
  await expect(addPlace(page)).toBeFocused();

  await addPlace(page).click();
  await typeName(page, "Home");
  await expect(page.getByRole("button", { name: "Rename Home" })).toBeFocused();

  await placeMenu(page, "Home", "Add a place inside");
  await typeName(page, "Living room");
  await expect(shelf(page, "Home, Living room")).toBeVisible();
  // For a moment the name that was typed stands there as well.
  await expect(heading(page, "Living room")).toHaveCount(1);
  // The empty heading is gone and nothing moves under the pointer any more.
  await expect(
    page.getByRole("button", { name: "Rename Home, Living room" }),
  ).toBeFocused();

  await page.getByRole("button", { name: "Rename Home, Living room" }).click();
  await typeName(page, "Lounge");
  await expect(shelf(page, "Home, Lounge")).toBeVisible();

  await placeMenu(page, "Home", "Add a place inside");
  await typeName(page, "Lounge");
  await expect(page.getByRole("alert")).toContainText(
    "There is already a place with this name",
  );
  await expect(nameField(page)).toHaveValue("Lounge");
  await nameField(page).fill("");
  await nameField(page).blur();
  await expect(nameField(page)).toHaveCount(0);

  await placeMenu(page, "Home, Lounge", "Rename");
  await expect(nameField(page)).toHaveValue("Lounge");
  await nameField(page).press("Escape");

  await placeMenu(page, "Home, Lounge", "Move this shelf to…");
  await pick(page, "Nothing, it is a place of its own");
  await expect(shelf(page, "Lounge")).toBeVisible();
});

test("with a home, a place goes to the top as a room of it", async ({
  page,
}) => {
  await setupAdmin(page);
  const home = await createLocation(page, "Home");
  const living = await createLocation(page, "Living room", home.id);
  await createLocation(page, "Big shelf", living.id);
  await createLocation(page, "Study", home.id);
  await page.goto("/library?view=shelves");

  // It is a room already.
  await placeMenu(page, "Study", "Move this room to…");
  await expect(page.getByRole("treeitem")).toHaveText([
    "Living room",
    "Big shelf",
  ]);
  await page.keyboard.press("Escape");

  await placeMenu(page, "Living room, Big shelf", "Move this shelf to…");
  // Without this shelf the home would be a room again.
  await expect(page.getByRole("treeitem")).toHaveText(["Living room", "Study"]);
  await page.keyboard.press("Escape");

  await createLocation(
    page,
    "Top board",
    (await createLocation(page, "Rack", living.id)).id,
  );
  await page.reload();
  await placeMenu(page, "Living room, Big shelf", "Move this shelf to…");
  await pick(page, "As a room of its own");
  await expect(shelf(page, "Big shelf")).toBeVisible();

  await addPlace(page).click();
  await typeName(page, "Attic");
  await expect(shelf(page, "Attic")).toBeVisible();
});

test("a place added far down is scrolled to and has the focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await setupAdmin(page);
  for (const name of ["Attic", "Bedroom", "Cellar", "Garage", "Hall"]) {
    await createLocation(page, name);
  }
  await page.goto("/library?view=shelves");
  await placeMenu(page, "Attic", "Add a place inside");
  await typeName(page, "Trunk");
  await expect(
    page.getByRole("button", { name: "Rename Attic, Trunk" }),
  ).toBeFocused();

  await addPlace(page).click();
  await typeName(page, "Workshop");
  const added = page.getByRole("button", { name: "Rename Workshop" });
  await expect(added).toBeFocused();
  await expect(added).toBeInViewport({ ratio: 1 });
});

test("a filter for a place shows its shelves and those inside", async ({
  page,
}) => {
  await setupAdmin(page);
  const home = await createLocation(page, "Home");
  const study = await createLocation(page, "Study", home.id);
  await createBook(page, { title: "Dune", copy: { locationId: study.id } });
  await createBook(page, { title: "Momo", copy: {} });
  await page.goto(`/library?view=shelves&location=${home.id}`);

  await expect(
    shelf(page, "Home, Study").getByRole("link", { name: "Dune" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Momo" })).toHaveCount(0);
  // An empty place would not be seen here.
  await expect(addPlace(page)).toHaveCount(0);
});

test("all books of a place move at once", async ({ page }) => {
  await setupAdmin(page);
  const study = await createLocation(page, "Study");
  await createLocation(page, "Attic");
  await createBook(page, { title: "Dune", copy: { locationId: study.id } });
  await createBook(page, { title: "Momo", copy: { locationId: study.id } });
  await page.goto("/library?view=shelves");

  await placeMenu(page, "Study", "Move all 2 books…");
  const dialog = page.getByRole("dialog", { name: "Move the books in Study" });
  await choose(dialog.getByLabel("Move to"), "Attic");
  await dialog.getByRole("button", { name: "Move", exact: true }).click();
  await expect(
    shelf(page, "Attic").getByRole("link", { name: "Momo" }),
  ).toBeVisible();
});

test("an empty place goes with undo, and stays when something was put there", async ({
  page,
}) => {
  await setupAdmin(page);
  await createLocation(page, "Study");
  const attic = await createLocation(page, "Attic");
  await page.goto("/library?view=shelves");
  const undo = page.getByRole("button", { name: "Undo: Attic deleted." });

  await placeMenu(page, "Attic", "Delete");
  await expect(undo).toBeFocused();
  await expect(shelf(page, "Attic")).toHaveCount(0);
  await undo.click();
  await expect(shelf(page, "Attic")).toBeVisible();

  await placeMenu(page, "Attic", "Delete");
  await expect(undo).toBeVisible();
  await createBook(page, { title: "Dune", copy: { locationId: attic.id } });
  // As when the page is left, which sends what waits.
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent("pagehide", { persisted: true }),
    ),
  );
  await expect(toasts(page)).toContainText(
    "Attic could not be deleted. Something was put there meanwhile, so it stays.",
  );
  await expect(
    shelf(page, "Attic").getByRole("link", { name: "Dune" }),
  ).toBeVisible();
});

test("deleting a place with books asks once where they go", async ({
  page,
}) => {
  await setupAdmin(page);
  const home = await createLocation(page, "Home");
  const study = await createLocation(page, "Study", home.id);
  await createBook(page, { title: "Dune", copy: { locationId: study.id } });
  await createBook(page, { title: "Momo", copy: { locationId: study.id } });
  await page.goto("/library?view=shelves");

  await placeMenu(page, "Home, Study", "Delete");
  const dialog = page.getByRole("dialog", { name: "Delete Study?" });
  const target = dialog.getByLabel("Where do its 2 books go?");
  await expect(target).toHaveText("Home");
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(toasts(page)).toContainText("Study deleted.");
  await expect(
    shelf(page, "Home").getByRole("link", { name: "Dune" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Rename Home" })).toBeFocused();
});

test("a name refused after the page was left is still said", async ({
  page,
}) => {
  await setupAdmin(page);
  await createLocation(page, "Study");
  await createLocation(page, "Attic");
  await page.goto("/library?view=shelves");
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/locations/*", async (route) => {
    await released;
    await route.continue();
  });

  await page.getByRole("button", { name: "Rename Study" }).click();
  await typeName(page, "Attic");
  await page.getByRole("link", { name: "Today", exact: true }).click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(nameField(page)).toHaveCount(0);
  release();
  await expect(toasts(page)).toContainText(
    "Attic was not saved. There is already a place with this name",
  );
});

/** A room of the home with two loose books and one on its shelf. */
async function seedRoom(page: Page) {
  await setupAdmin(page);
  const home = await createLocation(page, "Home");
  const living = await createLocation(page, "Living room", home.id);
  const big = await createLocation(page, "Big shelf", living.id);
  const study = await createLocation(page, "Study", home.id);
  for (const [title, locationId] of [
    ["Dune", living.id],
    ["Emma", living.id],
    ["Momo", big.id],
  ] as const) {
    await createBook(page, { title, copy: { locationId } });
  }
  return { home, living, big, study };
}

test("move all names the books that stand there, also under a filter", async ({
  page,
}) => {
  await seedRoom(page);
  await page.goto("/library?view=shelves");
  await moreFor(page, "Living room, Lying about").click();
  await expect(
    page.getByRole("menuitem", { name: "Move all 2 books…" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(moreFor(page, "Living room, Lying about")).toBeFocused();

  await page.goto("/library?view=shelves&q=Dune");
  await placeMenu(page, "Living room, Lying about", "Move all 2 books…");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel" })
    .click();
  // The heading of the room has a menu of its own.
  await expect(moreFor(page, "Living room, Lying about")).toBeFocused();
  const ids = await page
    .locator('[id^="place-menu-"]')
    .evaluateAll((all) => all.map(({ id }) => id));
  expect(new Set(ids).size).toBe(ids.length);
});

test("a room with shelves in a home is not deleted to without a place", async ({
  page,
}) => {
  const { study, living } = await seedRoom(page);
  await page.goto("/library?view=shelves");
  await placeMenu(page, "Living room", "Delete");
  const dialog = page.getByRole("dialog", { name: "Delete Living room?" });
  const target = dialog.getByLabel("Move its 3 books and 1 place to");
  await expect(target).toHaveText("Home");
  await target.click();
  await expect(page.getByRole("treeitem")).toHaveText(["Home", "Study"]);
  await pick(page, "Study");
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(toasts(page)).toContainText("Living room deleted.");
  await expect(
    shelf(page, "Study, Big shelf").getByRole("link", { name: "Momo" }),
  ).toBeVisible();
  await expect(
    shelf(page, "Study, Lying about").getByRole("link", { name: "Dune" }),
  ).toBeVisible();
  expect(study.id).not.toBe(living.id);
});

test("a shelf on its way out does not count for the room's deletion", async ({
  page,
}) => {
  await setupAdmin(page);
  const living = await createLocation(page, "Living room");
  await createLocation(page, "Box", living.id);
  await page.goto("/library?view=shelves");

  await placeMenu(page, "Living room, Box", "Delete");
  await expect(
    page.getByRole("button", { name: "Undo: Box deleted." }),
  ).toBeVisible();
  const sent = page.waitForResponse(
    (res) => res.request().method() === "DELETE",
  );
  await placeMenu(page, "Living room", "Delete");
  expect((await sent).status()).toBe(204);
  await expect(
    page.getByRole("button", { name: "Undo: Living room deleted." }),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("two shelves of one name are told apart by their buttons", async ({
  page,
}) => {
  await setupAdmin(page);
  for (const name of ["Study", "Cellar"]) {
    const room = await createLocation(page, name);
    await createLocation(page, "Shelf 1", room.id);
  }
  await page.goto("/library?view=shelves");
  for (const name of ["Rename Study, Shelf 1", "Rename Cellar, Shelf 1"]) {
    await expect(page.getByRole("button", { name })).toHaveCount(1);
  }
  await expect(heading(page, "Shelf 1")).toHaveCount(2);
});

test("a name is a target of 44 px for a finger", async ({ page, isMobile }) => {
  test.skip(!isMobile, "a finger's screen only");
  await setupAdmin(page);
  await createLocation(page, "Study");
  await page.goto("/library?view=shelves");
  const box = await page
    .getByRole("button", { name: "Rename Study" })
    .boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
});

test("a shelf moved out of the filtered place leaves the focus on the page", async ({
  page,
}) => {
  const { living, study } = await seedRoom(page);
  await page.goto(`/library?view=shelves&location=${living.id}`);
  await placeMenu(page, "Living room, Big shelf", "Move this shelf to…");
  await pick(page, "Study");
  await expect(shelf(page, "Study, Big shelf")).toHaveCount(0);
  await expect(heading(page, "Library")).toBeFocused();
  expect(study.id).toBeTruthy();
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
  await dialog.getByLabel("Place").click();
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
  await choose(dialog.getByLabel("Place"), "Study");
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
  await page.getByRole("dialog").getByLabel("Place").click();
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
