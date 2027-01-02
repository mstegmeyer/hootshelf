import type { Page } from "@playwright/test";
import { createBook, createCopy, createLocation } from "../catalogue.ts";
import { expect, setupAdmin, test } from "../fixtures.ts";
import { lendCopy } from "../loans.ts";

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
  await bar.getByRole("button", { name: "Select all shown" }).click();
  await expect(bar).toContainText("2 selected");
  // The choice stays when the view changes.
  await page.getByRole("button", { name: "Covers" }).click();
  await expect(bar).toContainText("2 selected");
  await page.getByRole("button", { name: "Shelves" }).click();
  await bar.getByRole("button", { name: "Move…" }).click();
  const window = page.getByRole("dialog", { name: "Move books" });
  await window.getByRole("button", { name: "Move to" }).click();
  await page.getByRole("treeitem", { name: "Without a place" }).click();
  await window.getByRole("button", { name: "Move", exact: true }).click();

  await expect(page.getByText("Moved 2 books.").first()).toBeVisible();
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
    big.getByRole("heading", { name: "Living room, Big shelf" }),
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
