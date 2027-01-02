import { expect, type Locator, type Page } from "@playwright/test";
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
      page.getByRole("heading", { name: "Book catalogues", level: 2 }),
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
        .getByText(/^\d+ ms$/),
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
    await page.getByRole("button", { name: "Test them all" }).click();
    await expect(page.getByText(/Tested with ISBN/)).toBeVisible();
    for (const name of [
      "Bibliothèque nationale de France (BnF)",
      "Biblioteca Nacional de España (BNE)",
    ]) {
      await expect(
        items.filter({ hasText: name }).getByText(/^\d+ ms$/),
      ).toBeVisible();
    }
  });
});

test.describe("dragging and testing catalogues", () => {
  test.use({ instanceEnv: { GOOGLE_BOOKS_API_KEY: "", DNB_COVERS_URL: "" } });

  const rows = (page: Page) =>
    page.getByRole("region", { name: "Order" }).getByRole("listitem");
  const grip = (page: Page, index: number) =>
    rows(page).nth(index).locator("[data-grip]");

  async function open(page: Page) {
    await setupAdmin(page);
    await page.goto("/settings/catalogues");
    await expect(rows(page).first()).toContainText("Open Library");
  }

  /** Takes the first catalogue by its grip below the second one. */
  async function drag(page: Page, isTouch: boolean) {
    // In the middle: a drop beside the window would hit nothing, and a
    // pointer near its edge scrolls the page.
    await rows(page)
      .nth(1)
      .evaluate((row) => row.scrollIntoView({ block: "center" }));
    // Measured in the page: a finger's events take its window's coordinates.
    const points = await grip(page, 0).evaluate((element) => {
      const from = element.getBoundingClientRect();
      const to = element.closest("li")?.nextElementSibling;
      const x = from.x + from.width / 2;
      return {
        start: { x, y: from.y + from.height / 2 },
        end: { x, y: (to?.getBoundingClientRect().bottom ?? 0) - 4 },
      };
    });
    const { start, end } = points;
    if (!isTouch) {
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(end.x, end.y, { steps: 8 });
      await page.mouse.up();
      return;
    }
    // Playwright has no finger that moves.
    await grip(page, 0).evaluate((element, { start, end }) => {
      const send = (
        target: EventTarget,
        type: string,
        at: { x: number; y: number },
        buttons: number,
      ) =>
        target.dispatchEvent(
          new PointerEvent(type, {
            pointerId: 9,
            pointerType: "touch",
            bubbles: true,
            cancelable: true,
            button: 0,
            buttons,
            clientX: at.x,
            clientY: at.y,
          }),
        );
      send(element, "pointerdown", start, 1);
      send(window, "pointermove", end, 1);
      send(window, "pointerup", end, 0);
    }, points);
  }

  test("a catalogue is dragged by its grip", async ({ page, isMobile }) => {
    await open(page);
    await drag(page, isMobile);
    await expect(rows(page).nth(1)).toContainText("Open Library");
    await expect(page.getByText("Open Library is now 2 of 5")).toBeAttached();
    await page.reload();
    await expect(rows(page).nth(1)).toContainText("Open Library");
  });

  test("a refused order is put back, with the reason", async ({ page }) => {
    await open(page);
    const answer = Promise.withResolvers<void>();
    await page.route("**/api/v1/catalogues", async (route) => {
      if (route.request().method() !== "PATCH") return route.continue();
      await answer.promise;
      await route.fulfill({
        status: 500,
        json: { error: { code: "internal", message: "broken" } },
      });
    });
    await page.getByRole("button", { name: "Move Open Library down" }).click();
    // Shown at once.
    await expect(rows(page).nth(1)).toContainText("Open Library");
    answer.resolve();
    await expect(rows(page).first()).toContainText("Open Library");
    await expect(page.getByText(/Something went wrong/)).toBeVisible();
  });

  /** Refuses the change numbered `refused`, once `release` is called. */
  async function refuseChange(page: Page, refused: number) {
    const release = Promise.withResolvers<void>();
    let count = 0;
    await page.route("**/api/v1/catalogues", async (route) => {
      if (route.request().method() !== "PATCH") return route.continue();
      const mine = ++count;
      if (mine === 1) await release.promise;
      if (mine !== refused) return route.continue();
      await route.fulfill({
        status: 500,
        json: { error: { code: "internal", message: "broken" } },
      });
    });
    return release.resolve;
  }

  for (const refused of [1, 2]) {
    test(`change ${refused} of two is refused: the other one shows`, async ({
      page,
    }) => {
      await open(page);
      const release = await refuseChange(page, refused);
      const switches = [
        page.getByRole("switch", { name: "Use Open Library" }),
        page.getByRole("switch", { name: "Use Google Books" }),
      ];
      for (const toggle of switches) await toggle.click();
      release();
      await expect(switches[2 - refused] as Locator).not.toBeChecked();
      await expect(switches[refused - 1] as Locator).toBeChecked();
      await expect(page.getByText(/Something went wrong/)).toBeVisible();
    });
  }

  test("the page asks nobody until it is told to", async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/catalogues/test")) asked.push(request.url());
    });
    await open(page);
    await expect(rows(page).first()).toContainText("Not asked yet");
    expect(asked).toEqual([]);
    await page.getByRole("button", { name: "Test Open Library" }).click();
    await expect(
      page.locator("[aria-live]").filter({ hasText: /Open Library: \d+ ms/ }),
    ).toBeAttached();
    await expect(rows(page).first()).toContainText(/\d+ ms/);
    await expect(rows(page).nth(2)).toContainText("Not asked yet");
    await page.getByRole("button", { name: "Test them all" }).click();
    await expect(page.getByText("Not asked yet")).toHaveCount(0);
    await expect(
      page
        .locator("[aria-live]")
        .filter({ hasText: /Open Library: .*BNE\): / }),
    ).toBeAttached();
  });

  test("an answer does not stay after its key was changed", async ({
    page,
  }) => {
    await open(page);
    const answer = Promise.withResolvers<void>();
    await page.route("**/api/v1/catalogues/test*", async (route) => {
      const response = await route.fetch();
      await answer.promise;
      await route.fulfill({ response });
    });
    await page
      .getByRole("textbox", { name: "API key" })
      .fill("AIzaSyBrowserKey9876");
    const answered = page.waitForResponse("**/api/v1/catalogues/test*");
    await page.getByRole("button", { name: "Save key" }).click();
    await page.getByRole("button", { name: "Remove key" }).click();
    await expect(page.getByText("No API key is set.")).toBeVisible();
    answer.resolve();
    await answered;
    const key = page.getByRole("region", { name: "Google Books API key" });
    await expect(key.getByText("Testing…")).toHaveCount(0);
    await expect(key.getByText(/ms|Does not answer|Needs a key/)).toHaveCount(
      0,
    );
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
