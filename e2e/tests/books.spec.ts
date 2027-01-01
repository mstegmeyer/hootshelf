import type { Locator, Page } from "@playwright/test";
import sharp from "sharp";
import { buildPdf } from "../../apps/server/src/test/epub.ts";
import {
  createBook,
  createCopy,
  createLocation,
  saveCover,
} from "../catalogue.ts";
import {
  addToBook,
  bookContents,
  bookMenu,
  contentsRow,
  editDetails,
  expect,
  rowAction,
  setupAdmin,
  test,
} from "../fixtures.ts";
import { lendCopy } from "../loans.ts";
import { dnbOnlyIsbn, unreachableIsbn } from "../metadata-stub.ts";
import { choose } from "../pick.ts";
import { addProgress, setStatus, today } from "../reading.ts";
import { dismissToast, toasts } from "../toast.ts";

/** The catalogues' recordings know covers of other editions for this ISBN. */
const editionsIsbn = "9781409150541";

test.describe("choosing a cover", () => {
  // A 1 x 1 PNG.
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==",
    "base64",
  );

  const stored = (bookId: string) =>
    `img[src^="/api/v1/books/${bookId}/cover"]`;

  test("takes another edition's cover and shows it everywhere", async ({
    page,
  }) => {
    await setupAdmin(page);
    const book = await createBook(page, {
      title: "The Girl on the Train",
      isbns: [editionsIsbn],
      copy: {},
    });
    await page.goto(`/books/${book.id}`);
    await page.getByRole("button", { name: "Choose cover" }).click();
    const picker = page.getByRole("dialog", { name: "Choose cover" });
    const first = picker.getByRole("button", { name: /^Current, .*, 1 of / });
    await expect(first).toHaveAttribute("aria-pressed", "true");
    const other = picker
      .getByRole("region", { name: "Other editions" })
      .getByRole("button")
      .first();
    await other.click();
    await expect(other).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(stored(book.id)).first()).toBeAttached();

    // The first place takes it off again, as there was none before.
    await first.click();
    await expect(first).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(stored(book.id))).toHaveCount(0);
    await other.click();
    await expect(page.locator(stored(book.id)).first()).toBeAttached();

    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();
    await expect(
      page.getByRole("button", { name: "Choose cover" }),
    ).toBeFocused();

    await page
      .getByRole("link", { name: "Library", exact: true })
      .filter({ visible: true })
      .first()
      .click();
    await expect(
      page
        .getByRole("link", { name: /The Girl on the Train/ })
        .locator(stored(book.id)),
    ).toBeVisible();
  });

  test("finds covers by title for a book without an ISBN", async ({ page }) => {
    await setupAdmin(page);
    const book = await createBook(page, {
      title: "Der Vorleser",
      authors: ["Bernhard Schlink"],
      copy: {},
    });
    await page.goto(`/books/${book.id}`);
    await page.getByRole("button", { name: "Choose cover" }).click();
    const picker = page.getByRole("dialog", { name: "Choose cover" });
    await picker
      .getByRole("region", { name: "Possibly another edition" })
      .getByRole("button")
      .first()
      .click();
    await expect(page.locator(stored(book.id)).first()).toBeAttached();
  });

  test("takes an own image, and refuses a file that is none", async ({
    page,
  }) => {
    await setupAdmin(page);
    const book = await createBook(page, { title: "Notes", copy: {} });
    await page.goto(`/books/${book.id}`);
    await page
      .getByRole("main")
      .getByRole("button", { name: "More", exact: true })
      .click();
    await page.getByRole("menuitem", { name: "Choose cover" }).click();
    const picker = page.getByRole("dialog", { name: "Choose cover" });
    const upload = picker.getByLabel("Upload image");
    await upload.setInputFiles({
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("not a picture"),
    });
    await expect(
      picker.getByText("This file is not an image we can read."),
    ).toBeVisible();

    await upload.setInputFiles({
      name: "cover.png",
      mimeType: "image/png",
      buffer: png,
    });
    await expect(
      picker.getByRole("button", { name: "Your image" }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(stored(book.id)).first()).toBeAttached();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("button", { name: "Choose cover" }),
    ).toBeFocused();
    await expect(page.locator(stored(book.id)).last()).toBeVisible();
  });

  test("says a refusal with its reason after the choice was closed", async ({
    page,
  }) => {
    await setupAdmin(page);
    const book = await createBook(page, { title: "Notes", copy: {} });
    const answer = Promise.withResolvers<void>();
    await page.route(`**/api/v1/books/${book.id}/cover`, async (route) => {
      await answer.promise;
      await route.fulfill({
        status: 413,
        json: { error: { code: "file_too_large", message: "too large" } },
      });
    });
    await page.goto(`/books/${book.id}`);
    const cover = page.getByRole("button", { name: "Choose cover" });
    await cover.click();
    const picker = page.getByRole("dialog", { name: "Choose cover" });
    await picker.getByLabel("Upload image").setInputFiles({
      name: "cover.png",
      mimeType: "image/png",
      buffer: png,
    });
    await picker.getByRole("button", { name: "Close" }).click();
    await expect(picker).toBeHidden();
    answer.resolve();
    await expect(
      page.getByText(
        "The cover of “Notes” was not saved. This file is too large.",
      ),
    ).toBeVisible();
  });

  /** Hands the picture to the element as a drop or a paste would. */
  const give = (target: Locator, how: "drop" | "paste") =>
    target.evaluate(
      (element, [base64, how]) => {
        const data = new DataTransfer();
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        data.items.add(new File([bytes], "cover.png", { type: "image/png" }));
        const event = new Event(how, { bubbles: true, cancelable: true });
        Object.defineProperty(
          event,
          how === "drop" ? "dataTransfer" : "clipboardData",
          { value: data },
        );
        element.dispatchEvent(event);
      },
      [png.toString("base64"), how] as const,
    );

  const openChoice = async (page: Page) => {
    await page.getByRole("button", { name: "Choose cover" }).click();
    return page.getByRole("dialog", { name: "Choose cover" });
  };

  const upload = (picker: Locator) =>
    picker.getByLabel("Upload image").setInputFiles({
      name: "cover.png",
      mimeType: "image/png",
      buffer: png,
    });

  for (const how of ["drop", "paste"] as const) {
    test(`takes a picture by ${how}, also outside the choice`, async ({
      page,
    }) => {
      await setupAdmin(page);
      const book = await createBook(page, { title: "Notes", copy: {} });
      await page.goto(`/books/${book.id}`);
      const picker = await openChoice(page);
      await give(page.locator("body"), how);
      await expect(
        picker.getByRole("button", { name: "Your image" }),
      ).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator(stored(book.id)).first()).toBeAttached();
    });
  }

  test("puts the old cover back from its bytes", async ({ page }) => {
    await setupAdmin(page);
    const book = await createBook(page, { title: "Notes", copy: {} });
    await saveCover(page, book.id, "#ff0000");
    const served = async (url: string) => {
      const answer = await page.request.get(url);
      const image = sharp(await answer.body());
      const { width, height } = await image.metadata();
      const [red, green] = (await image.stats()).channels;
      return {
        width,
        height,
        red: (red?.mean ?? 0) > 200 && (green?.mean ?? 255) < 60,
      };
    };
    const current = async () => {
      const answer = await page.request.get(`/api/v1/books/${book.id}`);
      return (await answer.json()).coverUrl as string;
    };
    const old = await served(await current());

    await page.goto(`/books/${book.id}`);
    const picker = await openChoice(page);
    await upload(picker);
    await expect
      .poll(async () => (await served(await current())).width)
      .toBe(1);
    await picker.getByRole("button", { name: /^Current, / }).click();
    await expect.poll(async () => served(await current())).toEqual(old);

    await page.keyboard.press("Escape");
    await page
      .getByRole("link", { name: "Library", exact: true })
      .filter({ visible: true })
      .first()
      .click();
    const shown = page
      .getByRole("link", { name: /Notes/ })
      .locator(stored(book.id));
    await expect
      .poll(async () => {
        const src = await shown.getAttribute("src");
        return (await served(src ?? "")).red;
      })
      .toBe(true);
  });

  test("shows the new cover though its answer was lost", async ({ page }) => {
    await setupAdmin(page);
    const book = await createBook(page, { title: "Notes", copy: {} });
    await page.route(`**/api/v1/books/${book.id}/cover`, async (route) => {
      // WebKit hands a route no file, so another cover stands for the sent one.
      await saveCover(page, book.id, "#ff0000");
      await route.abort();
    });
    await page.goto(`/books/${book.id}`);
    await upload(await openChoice(page));
    await expect(page.locator(stored(book.id)).first()).toBeAttached();
  });

  test("keeps the presses in order when opened again while sending", async ({
    page,
  }) => {
    await setupAdmin(page);
    const book = await createBook(page, { title: "Notes", copy: {} });
    const answer = Promise.withResolvers<void>();
    const sent: string[] = [];
    await page.route(`**/api/v1/books/${book.id}/cover`, async (route) => {
      sent.push(route.request().method());
      await answer.promise;
      await route.continue();
    });
    await page.goto(`/books/${book.id}`);
    const picker = await openChoice(page);
    await upload(picker);
    await picker.getByRole("button", { name: "Close" }).click();
    const first = (await openChoice(page)).getByRole("button", {
      name: /^Current, /,
    });
    await first.click();
    await expect(first).toHaveAttribute("aria-pressed", "true");
    expect(sent).toEqual(["PUT"]);
    answer.resolve();
    await expect.poll(() => sent).toEqual(["PUT", "DELETE"]);
    await expect(page.locator(stored(book.id))).toHaveCount(0);
  });

  test("shows the last own picture that was taken when the next is refused", async ({
    page,
  }) => {
    await setupAdmin(page);
    const book = await createBook(page, { title: "Notes", copy: {} });
    await page.goto(`/books/${book.id}`);
    const picker = await openChoice(page);
    const own = picker.getByRole("button", { name: "Your image" });
    await upload(picker);
    await expect(page.locator(stored(book.id)).first()).toBeAttached();
    await expect(own).toHaveAttribute("aria-busy", "false");
    const taken = await own.locator("img").getAttribute("src");

    await page.route(`**/api/v1/books/${book.id}/cover`, (route) =>
      route.fulfill({
        status: 413,
        json: { error: { code: "file_too_large", message: "too large" } },
      }),
    );
    await upload(picker);
    await expect(picker.getByText("This file is too large.")).toBeInViewport();
    await expect(own.locator("img")).toHaveAttribute("src", taken ?? "");
    await expect(own).toHaveAttribute("aria-pressed", "true");
  });

  test("shows why a picture was refused, until another is pressed", async ({
    page,
  }) => {
    await setupAdmin(page);
    const book = await createBook(page, { title: "Notes", copy: {} });
    await page.setViewportSize({ width: 390, height: 500 });
    await page.goto(`/books/${book.id}`);
    const picker = await openChoice(page);
    await picker.getByLabel("Upload image").setInputFiles({
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("not a picture"),
    });
    const refusal = picker.getByText("This file is not an image we can read.");
    await expect(refusal).toBeInViewport();
    await picker.getByRole("button", { name: /^Current, / }).click();
    await expect(refusal).toHaveCount(0);
  });

  test("drops the message of an older press once a newer one is taken", async ({
    page,
  }) => {
    await setupAdmin(page);
    const book = await createBook(page, { title: "Notes", copy: {} });
    const answer = Promise.withResolvers<void>();
    let requests = 0;
    const newer = Promise.withResolvers<void>();
    await page.route(`**/api/v1/books/${book.id}/cover`, async (route) => {
      if (++requests > 1) {
        await newer.promise;
        return route.continue();
      }
      await answer.promise;
      await route.fulfill({
        status: 413,
        json: { error: { code: "file_too_large", message: "too large" } },
      });
    });
    await page.goto(`/books/${book.id}`);
    const picker = await openChoice(page);
    await upload(picker);
    await upload(picker);
    answer.resolve();
    const refusal = picker.getByText("This file is too large.");
    await expect(refusal).toBeVisible();
    newer.resolve();
    await expect(refusal).toHaveCount(0);
    await expect(page.locator(stored(book.id)).first()).toBeAttached();
    await expect(picker).toBeVisible();
  });

  test("reaches the choices on a phone held sideways", async ({ page }) => {
    await setupAdmin(page);
    const book = await createBook(page, { title: "Notes", copy: {} });
    await page.setViewportSize({ width: 667, height: 375 });
    await page.goto(`/books/${book.id}`);
    const picker = await openChoice(page);
    const first = picker.getByRole("button", { name: /^Current, / });
    await first.scrollIntoViewIfNeeded();
    await expect(first).toBeInViewport({ ratio: 0.9 });
  });

  test("sends nothing while offline", async ({ page, context }) => {
    await setupAdmin(page);
    const book = await createBook(page, { title: "Notes", copy: {} });
    await page.goto(`/books/${book.id}`);
    await page.getByRole("button", { name: "Choose cover" }).click();
    const picker = page.getByRole("dialog", { name: "Choose cover" });
    await context.setOffline(true);
    await expect(
      picker.getByText("Needs a connection to the server."),
    ).toBeVisible();
    await expect(
      picker.getByRole("button", { name: "Upload image" }),
    ).toHaveAttribute("aria-disabled", "true");
  });

  test("says so when the catalogues cannot be reached", async ({ page }) => {
    await setupAdmin(page);
    const book = await createBook(page, {
      title: "Codex",
      isbns: [unreachableIsbn],
      copy: {},
    });
    await page.goto(`/books/${book.id}`);
    await page.getByRole("button", { name: "Choose cover" }).click();
    await expect(
      page.getByText("The catalogues cannot be reached right now."),
    ).toBeVisible();
  });
});

test("moving a copy to another location", async ({ page }) => {
  await setupAdmin(page);
  const home = await createLocation(page, "Home");
  const shelf = await createLocation(page, "Shelf A", home.id);
  await createLocation(page, "Lake house");
  const book = await createBook(page, {
    title: "Dune",
    authors: ["Frank Herbert"],
    copy: { locationId: shelf.id, format: "paperback" },
  });
  await page.goto(`/books/${book.id}`);
  await expect(page.getByRole("heading", { name: "Dune" })).toBeVisible();
  const copies = bookContents(page);
  await expect(copies.getByText("Home › Shelf A")).toBeVisible();

  await rowAction(page, copies, "Move to another place");
  const dialog = page.getByRole("dialog", { name: "Move this copy" });
  await choose(dialog.getByLabel("Place"), "Lake house");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(copies.getByText("Lake house")).toBeVisible();
  await expect(copies.getByText("Home › Shelf A")).toHaveCount(0);
});

test("a cancelled move starts again from the copy's location", async ({
  page,
}) => {
  await setupAdmin(page);
  const home = await createLocation(page, "Home");
  const shelf = await createLocation(page, "Shelf A", home.id);
  await createLocation(page, "Lake house");
  const book = await createBook(page, {
    title: "Dune",
    copy: { locationId: shelf.id },
  });
  await page.goto(`/books/${book.id}`);
  const copies = bookContents(page);
  await rowAction(page, copies, "Move to another place");
  const dialog = page.getByRole("dialog", { name: "Move this copy" });
  await choose(dialog.getByLabel("Place"), "Lake house");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();

  await rowAction(page, copies, "Move to another place");
  await expect(
    page.getByRole("dialog", { name: "Move this copy" }).getByLabel("Place"),
  ).toHaveText(/^Shelf A\s*Home$/);
});

test("moving a copy to a new place inside a room", async ({ page }) => {
  await setupAdmin(page);
  await createLocation(page, "Room");
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  const copies = bookContents(page);
  await rowAction(page, copies, "Move to another place");
  const dialog = page.getByRole("dialog", { name: "Move this copy" });

  await choose(dialog.getByLabel("Place"), "Room");
  await dialog.getByLabel("Place").click();
  // The places chosen before are offered on top, but not the one chosen now.
  await expect(page.getByRole("group", { name: "Used lately" })).toBeHidden();
  await page
    .getByRole("combobox", { name: "Find or add a place" })
    .fill("New shelf");
  await page.getByRole("treeitem", { name: "Add “New shelf” in Room" }).click();
  await expect(dialog.getByLabel("Place")).toHaveText(/^New shelf\s*Room$/);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(copies.getByText("Room › New shelf")).toBeVisible();

  await rowAction(page, copies, "Move to another place");
  await choose(dialog.getByLabel("Place"), "Without a place");
  await dialog.getByLabel("Place").click();
  await page
    .getByRole("group", { name: "Used lately" })
    .getByRole("button", { name: "New shelf" })
    .click();
  await expect(dialog.getByLabel("Place")).toHaveText(/^New shelf\s*Room$/);
});

/** What has taken the place of a copy that is about to go. */
const removedCopy = (page: Page, text = "Copy removed") =>
  bookContents(page).getByRole("listitem").filter({ hasText: text });
const leavesWithIt = "Copy removed. The book leaves the library with it.";

const isOnServer = async (page: Page, bookId: string) =>
  (await page.request.get(`/api/v1/books/${bookId}`)).status() === 200;

test("removing the last copy of a book without history deletes it", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto("/library");
  await page.getByRole("link", { name: /Dune/ }).click();

  await rowAction(page, bookContents(page), "Remove this copy");
  await expect(removedCopy(page)).toContainText(leavesWithIt);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const undo = bookContents(page).getByRole("button", { name: /^Undo/ });
  await expect(undo).toBeFocused();
  await undo.press("Enter");
  await expect(contentsRow(page, "Copy")).toBeVisible();
  await expect(removedCopy(page)).toHaveCount(0);

  await rowAction(page, bookContents(page), "Remove this copy");
  await expect(undo).toBeVisible();
  expect(await isOnServer(page, book.id)).toBe(true);
  await page.goto("/library");
  await expect.poll(() => isOnServer(page, book.id)).toBe(false);
  await page.reload();
  await expect(page.getByText("Your library is empty.")).toBeVisible();
});

test("the page of a book that leaves with its last copy leads to the library", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  await createBook(page, { title: "Dune", copy: {} });
  await createBook(page, { title: "Emma", copy: {} });
  await page.goto("/library");
  await page.getByRole("link", { name: /Dune/ }).click();
  await rowAction(page, bookContents(page), "Remove this copy");
  await expect(removedCopy(page)).toBeVisible();
  await page.clock.fastForward(10_000);
  await expect(page).toHaveURL(/\/library$/);
  await expect(toasts(page)).toContainText("Removed “Dune” from the library");
  await expect(
    page.getByRole("list", { name: "Books" }).getByRole("listitem"),
  ).toContainText(["Emma"]);
});

test("only the copy removed last takes the book with it", async ({ page }) => {
  await page.clock.install();
  await setupAdmin(page);
  const cellar = await createLocation(page, "Cellar");
  const attic = await createLocation(page, "Attic");
  const book = await createBook(page, {
    title: "Dune",
    copy: { locationId: cellar.id },
  });
  await createCopy(page, book.id, { locationId: attic.id });
  await page.goto(`/books/${book.id}`);
  const rows = bookContents(page).getByRole("listitem");
  const row = (place: string) => rows.filter({ hasText: place });

  await rowAction(page, row("Cellar"), "Remove this copy");
  await expect(removedCopy(page)).toHaveCount(1);
  await expect(removedCopy(page, leavesWithIt)).toHaveCount(0);
  await rowAction(page, row("Attic"), "Remove this copy");
  await expect(rows).toHaveText([/^Copy removedUndo$/, /leaves the library/]);

  await rows.first().getByRole("button").click();
  await expect(rows).toHaveText([/Cellar/, /^Copy removedUndo$/]);
  await page.clock.fastForward(10_000);
  await expect(rows).toHaveText([/Cellar/]);
  await expect(toasts(page).getByRole("listitem")).toHaveCount(0);
});

test("a book that leaves with its last copy cannot be changed until Undo", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const cellar = await createLocation(page, "Cellar");
  const book = await createBook(page, { title: "Dune", copy: {} });
  await createCopy(page, book.id, { locationId: cellar.id });
  await page.goto(`/books/${book.id}`);
  const button = (name: string) =>
    page.getByRole("main").getByRole("button", { name, exact: true });
  const changes = [button("Add")];
  const cover = button("Choose cover");
  const rows = bookContents(page).getByRole("listitem");
  const cellarRow = rows.filter({ hasText: "Cellar" });

  await rowAction(page, cellarRow, "Remove this copy");
  await expect(removedCopy(page)).toBeVisible();
  for (const change of changes) await expect(change).toBeVisible();

  // From the top of the page, which may scroll when a row gets another height.
  const top = () =>
    rows
      .first()
      .evaluate((row) => row.getBoundingClientRect().top + window.scrollY);
  const before = await top();
  await rowAction(page, rows.first(), "Remove this copy");
  await expect(removedCopy(page, leavesWithIt)).toBeVisible();
  for (const change of changes) await expect(change).toHaveCount(0);
  expect(await top()).toBe(before);
  await button("More").click();
  await expect(page.getByRole("menu")).toBeVisible();
  for (const name of ["Edit details", "Choose cover"]) {
    await expect(page.getByRole("menuitem", { name })).toHaveCount(0);
  }
  await page.keyboard.press("Escape");
  // Inert, which the locator does not know.
  await cover.click({ force: true });
  await cover.focus();
  await expect(cover).not.toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await rows.first().getByRole("button").click();
  for (const change of changes) await expect(change).toBeVisible();
  await cover.click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("the last copy stays while an e-book is on its way to the book", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await createCopy(page, book.id);
  const arrive = Promise.withResolvers<void>();
  await page.route(/\/uploads\/[^/]+\/files/, async (route) => {
    await arrive.promise;
    await route.continue();
  });
  await page.goto(`/books/${book.id}`);
  const rows = bookContents(page).getByRole("listitem");
  const removeBook = page.getByRole("menuitem", {
    name: "Remove from library",
  });
  const openMenu = page.getByRole("button", { name: "More", exact: true });
  const chooser = page.waitForEvent("filechooser");
  await addToBook(page, "Add e-book");
  await (await chooser).setFiles({
    name: "dune.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(buildPdf()),
  });
  await expect(bookContents(page).getByRole("progressbar")).toBeVisible();
  const inMenu = page
    .getByRole("navigation", { name: "Main" })
    .getByText("Uploading");
  await expect(inMenu).toBeVisible();
  await openMenu.click();
  await expect(removeBook).toHaveCount(0);
  await page.keyboard.press("Escape");

  await rowAction(page, rows.first(), "Remove this copy");
  await expect(removedCopy(page)).toBeVisible();
  const more = rows.nth(1).getByRole("button", { name: /^More for / });
  const removeCopy = page.getByRole("menuitem", { name: "Remove this copy" });
  await more.click();
  await expect(removeCopy).toBeDisabled();
  await page.keyboard.press("Escape");

  arrive.resolve();
  await expect(contentsRow(page, "E-book · PDF")).toBeVisible();
  await expect(inMenu).toBeHidden();
  await openMenu.click();
  await expect(removeBook).toBeVisible();
  await page.keyboard.press("Escape");
  await rowAction(page, rows.nth(1), "Remove this copy");
  await expect(removedCopy(page)).toHaveCount(2);
  await expect(removedCopy(page, leavesWithIt)).toHaveCount(0);
});

test("removing the last copy says that the book stays when another was added since", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await setStatus(page.request, book.id, "abandoned");
  await page.goto(`/books/${book.id}`);
  await rowAction(page, bookContents(page), "Remove this copy");
  await expect(removedCopy(page)).toContainText(leavesWithIt);
  await createCopy(page, book.id);
  await page.clock.fastForward(10_000);
  await expect(toasts(page)).toContainText(
    "“Dune” stays in the library because it was modified in the meantime.",
  );
  await expect(removedCopy(page)).toHaveCount(0);
  await expect(contentsRow(page, "Copy")).toHaveCount(1);
  await dismissToast(page);

  // Now it stays in the reading history only.
  await rowAction(page, bookContents(page), "Remove this copy");
  await expect(removedCopy(page)).toContainText(leavesWithIt);
  await page.clock.fastForward(10_000);
  await expect(bookContents(page).getByRole("listitem")).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(book.id));
  await expect(toasts(page).getByRole("listitem")).toHaveCount(0);
});

test("a copy that is lent out before it is gone comes back", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  await rowAction(page, bookContents(page), "Remove this copy");
  await expect(removedCopy(page)).toBeVisible();
  await lendCopy(page, book.copies[0]?.id ?? "", { name: "Lena" });
  await page.clock.fastForward(10_000);
  await expect(toasts(page)).toContainText(
    "The copy of “Dune” could not be deleted. It is lent out and can be removed once it is back.",
  );
  await expect(contentsRow(page, "Copy")).toContainText("Lena");
});

test("entering a taken ISBN by hand refuses it and links to that book", async ({
  page,
}) => {
  await setupAdmin(page);
  const home = await createLocation(page, "Home");
  const book = await createBook(page, {
    title: "The Name of the Rose",
    authors: ["Umberto Eco"],
    isbns: ["9780156001311"],
    copy: { locationId: home.id },
  });
  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByRole("tab", { name: "Enter by hand" }).click();
  await dialog.getByLabel("Title", { exact: true }).fill("Name of the Rose");
  await dialog.getByRole("textbox", { name: "ISBN" }).fill("0-15-600131-4");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();

  await expect(
    dialog.getByText("Another book already has this ISBN."),
  ).toBeVisible();
  await dialog.getByRole("link", { name: "Open that book" }).click();
  await expect(page).toHaveURL(new RegExp(`/books/${book.id}$`));
});

test("a publication year beyond next year is not accepted by hand", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByRole("tab", { name: "Enter by hand" }).click();
  await dialog.getByLabel("Title", { exact: true }).fill("Far future");
  const year = dialog.getByLabel("Year");
  await year.fill("9999");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();

  await expect(year).toHaveJSProperty("validity.rangeOverflow", true);
  await expect(dialog).toBeVisible();
});

test("a matched book can be skipped while adding several", async ({ page }) => {
  await setupAdmin(page);
  await createBook(page, {
    title: "Fantastic Mr. Fox",
    isbns: ["9780140328721"],
    copy: {},
  });
  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog
    .getByRole("searchbox", { name: "Title, author or ISBN" })
    .fill("9780547928227");
  await dialog.getByRole("button", { name: "Search", exact: true }).click();
  await dialog.getByRole("button", { name: "Add and enter next" }).click();
  await expect(dialog.getByRole("status")).toHaveText(
    "“The Hobbit” was added.",
  );

  await dialog
    .getByRole("searchbox", { name: "Title, author or ISBN" })
    .fill("9780140328721");
  await dialog.getByRole("button", { name: "Search", exact: true }).click();
  await expect(
    dialog.getByRole("region", {
      name: "This book is already in your library",
    }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Skip" }).click();

  const field = dialog.getByRole("searchbox", {
    name: "Title, author or ISBN",
  });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(page.getByText("2 of 2 shown")).toBeVisible();
});

test("the book page names the book's language", async ({ page }) => {
  await setupAdmin(page);
  const known = await createBook(page, {
    title: "Middlemarch",
    publishedYear: 1983,
    pageCount: 536,
    language: "en",
    copy: {},
  });
  await page.goto(`/books/${known.id}`);
  for (const fact of ["1983", "536 pages", "English"]) {
    await expect(page.getByText(fact, { exact: true })).toBeVisible();
  }

  const unknown = await createBook(page, {
    title: "Codex",
    language: "xx",
    copy: {},
  });
  await page.goto(`/books/${unknown.id}`);
  await expect(page.getByText("xx", { exact: true })).toBeVisible();
});

test("editing the page count below the logged progress says how far it is", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Middlemarch",
    pageCount: 536,
    copy: {},
  });
  await setStatus(page.request, book.id, "reading");
  await addProgress(page.request, book.id, today(), 200);
  await page.goto(`/books/${book.id}`);
  await editDetails(page);
  const dialog = page.getByRole("dialog", { name: "Edit details" });
  await dialog.getByLabel("Pages").fill("100");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(
    dialog.getByText(
      "Progress is logged up to page 200, so the book needs at least 200 pages.",
    ),
  ).toBeVisible();
});

test("a book's length is asked for only once wanted", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  await editDetails(page);
  const dialog = page.getByRole("dialog", { name: "Edit details" });
  await expect(dialog.getByLabel("Title", { exact: true })).toHaveValue("Dune");
  await expect(dialog.getByRole("group", { name: "Length" })).toHaveCount(0);
  await expect(dialog.getByLabel("Hours")).toHaveCount(0);

  await dialog.getByRole("button", { name: "Add listening length" }).click();
  const length = dialog.getByRole("group", { name: "Length" });
  await expect(length.getByLabel("Hours")).toBeFocused();
  await expect(
    dialog.getByText("For an audiobook you listen to outside Hootshelf."),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Add listening length" }),
  ).toHaveCount(0);
});

test("a book's length is set, shown and cleared", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  await editDetails(page);
  const dialog = page.getByRole("dialog", { name: "Edit details" });
  await dialog.getByRole("button", { name: "Add listening length" }).click();
  const length = dialog.getByRole("group", { name: "Length" });
  await length.getByLabel("Hours").fill("10");
  await length.getByLabel("Minutes").fill("5");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("img", { name: "10 h 5 min to listen to" }),
  ).toBeVisible();

  await editDetails(page);
  await expect(length.getByLabel("Hours")).toHaveValue("10");
  await expect(length.getByLabel("Minutes")).toHaveValue("5");
  await length.getByLabel("Hours").fill("");
  await length.getByLabel("Minutes").fill("");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("img", { name: /to listen to/ })).toHaveCount(0);
});

test("a book's language is picked by name", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Der Zauberberg",
    language: "de",
    copy: {},
  });
  await page.goto(`/books/${book.id}`);
  await editDetails(page);
  const dialog = page.getByRole("dialog", { name: "Edit details" });
  const language = dialog.getByRole("button", {
    name: "Language",
    exact: true,
  });
  await expect(language).toHaveText("German");
  await choose(language, "French");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("French", { exact: true })).toBeVisible();
  const saved = await page.request.get(`/api/v1/books/${book.id}`);
  expect((await saved.json()).language).toBe("fr");

  await editDetails(page);
  await choose(language, "Other…");
  const code = dialog.getByRole("textbox", { name: "Language code" });
  await expect(code).toBeFocused();
  await code.fill("ca");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Catalan", { exact: true })).toBeVisible();

  // Not in the list, so it comes back as an option of its own.
  await editDetails(page);
  await expect(language).toHaveText("Catalan");
});

test("a book's language outside the list is kept", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Heidi",
    language: "gsw",
    copy: {},
  });
  await page.goto(`/books/${book.id}`);
  await editDetails(page);
  const dialog = page.getByRole("dialog", { name: "Edit details" });
  await expect(
    dialog.getByRole("button", { name: "Language", exact: true }),
  ).toHaveText(/^(gsw|Swiss German)$/);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  const saved = await page.request.get(`/api/v1/books/${book.id}`);
  expect((await saved.json()).language).toBe("gsw");
});

test("the head's menu opens the book's edits", async ({ page }) => {
  await setupAdmin(page);
  const withIsbn = await createBook(page, {
    title: "Der Teepalast",
    isbns: [dnbOnlyIsbn],
    copy: {},
  });
  const withoutIsbn = await createBook(page, { title: "Notes", copy: {} });

  await page.goto(`/books/${withIsbn.id}`);
  await editDetails(page);
  const details = page.getByRole("dialog", { name: "Edit details" });
  await expect(details.getByLabel("Title", { exact: true })).toHaveValue(
    "Der Teepalast",
  );
  await page.keyboard.press("Escape");
  await expect(details).toBeHidden();

  await editDetails(page);
  const load = details.getByRole("button", {
    name: "Load details from the catalogue",
  });
  await load.click();
  const update = page.getByRole("dialog", {
    name: "Load details from the catalogue?",
  });
  await expect(update).toContainText("will be replaced");
  await update.getByRole("button", { name: "Cancel" }).click();
  await expect(update).toBeHidden();
  // Only the confirmation closes; the form stays.
  await expect(details).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto(`/books/${withoutIsbn.id}`);
  await expect(page.getByRole("heading", { name: "Notes" })).toBeVisible();
  await editDetails(page);
  await expect(details).toBeVisible();
  await expect(load).toHaveCount(0);
});

test("Escape closes a question over the edit form as soon as it has focus, keeping the form", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Der Teepalast",
    isbns: [dnbOnlyIsbn],
    copy: {},
  });
  await page.goto(`/books/${book.id}`);
  await editDetails(page);
  const details = page.getByRole("dialog", { name: "Edit details" });
  const title = details.getByLabel("Title", { exact: true });
  await title.fill("Half a title");

  await details
    .getByRole("button", { name: "Load details from the catalogue" })
    .focus();
  // A real key press only sometimes arrives before Radix has handed Escape on
  // to the new dialog, a few milliseconds after its focus.
  await page.evaluate(() =>
    document.addEventListener(
      "focusin",
      ({ target }) =>
        queueMicrotask(() =>
          target?.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: "Escape",
              bubbles: true,
              cancelable: true,
            }),
          ),
        ),
      { once: true },
    ),
  );
  await page.keyboard.press("Enter");

  await expect(
    page.getByRole("dialog", { name: "Load details from the catalogue?" }),
  ).toBeHidden();
  await expect(title).toHaveValue("Half a title");
});

const libraryBooks = (page: Page) =>
  page.getByRole("list", { name: "Books" }).getByRole("listitem");

/** Removes the book of the page, which has no files to ask about. */
async function removeBook(page: Page) {
  await bookMenu(page, "Remove from library");
  await expect(page).toHaveURL(/\/library/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test("books without files are removed without a question and come back with Undo", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const dune = await createBook(page, { title: "Dune", copy: {} });
  await createCopy(page, dune.id);
  await createBook(page, { title: "Emma", copy: {} });

  await page.goto(`/books/${dune.id}`);
  await removeBook(page);
  await expect(libraryBooks(page)).toHaveText([/Emma/]);
  await expect(toasts(page)).toContainText("Removed “Dune” from the library");
  // Not counted any more, though it can still come back.
  await expect(page.getByText("1 of 1 shown")).toBeVisible();
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(libraryBooks(page)).toHaveText([/Emma/, /Dune/]);
  await page.clock.fastForward(20_000);
  expect(await isOnServer(page, dune.id)).toBe(true);

  await page.getByRole("link", { name: /Dune/ }).click();
  await removeBook(page);
  await expect(libraryBooks(page)).toHaveText([/Emma/]);
  await page.clock.fastForward(10_000);
  await expect.poll(() => isOnServer(page, dune.id)).toBe(false);
  await expect(page.getByText("1 of 1 shown")).toBeVisible();
  await expect(libraryBooks(page)).toHaveText([/Emma/]);
  await expect(toasts(page).getByRole("listitem")).toHaveCount(0);
});

test("undoing the removal of a book brings back the copy removed before it", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const dune = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${dune.id}`);
  await rowAction(page, bookContents(page), "Remove this copy");
  await expect(removedCopy(page)).toBeVisible();
  await page.clock.fastForward(3_000);
  await removeBook(page);
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(libraryBooks(page)).toHaveText([/Dune/]);
  await page.clock.fastForward(20_000);
  await page.getByRole("link", { name: /Dune/ }).click();
  await expect(contentsRow(page, "Copy")).toBeVisible();
  await expect(removedCopy(page)).toHaveCount(0);
  expect(await isOnServer(page, dune.id)).toBe(true);
});

for (const first of ["book", "copy"]) {
  test(`Undo brings back a book and its copy while the library still loads, the ${first} removed first`, async ({
    page,
  }) => {
    await page.clock.install();
    await setupAdmin(page);
    const dune = await createBook(page, { title: "Dune", copy: {} });
    const load = Promise.withResolvers<void>();
    await page.route(/\/assets\/library-/, async (route) => {
      await load.promise;
      await route.continue();
    });
    await page.goto(`/books/${dune.id}`);
    const remove = {
      book: () => bookMenu(page, "Remove from library"),
      copy: () => rowAction(page, bookContents(page), "Remove this copy"),
    };
    await remove[first === "book" ? "book" : "copy"]();
    await page.clock.fastForward(1_000);
    await remove[first === "book" ? "copy" : "book"]();
    await expect(removedCopy(page)).toHaveCount(0);

    await toasts(page).getByRole("button", { name: "Undo" }).click();
    await page.clock.fastForward(20_000);
    load.resolve();
    await expect(libraryBooks(page)).toHaveText([/Dune/]);
    const answer = await page.request.get(`/api/v1/books/${dune.id}`);
    expect((await answer.json()).copies).toHaveLength(1);
  });
}

test("undoing the removal of a book leaves out a copy that was being removed already", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const cellar = await createLocation(page, "Cellar");
  const attic = await createLocation(page, "Attic");
  const dune = await createBook(page, {
    title: "Dune",
    copy: { locationId: cellar.id },
  });
  await createCopy(page, dune.id, { locationId: attic.id });
  const answer = Promise.withResolvers<void>();
  await page.route(/\/copies\/[^/]+$/, async (route) => {
    await answer.promise;
    await route.continue();
  });
  await page.goto(`/books/${dune.id}`);
  const rows = bookContents(page).getByRole("listitem");
  await rowAction(page, rows.filter({ hasText: "Cellar" }), "Remove this copy");
  const sent = page.waitForRequest(/\/copies\//);
  await page.clock.fastForward(10_000);
  await sent;
  await removeBook(page);
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await page.getByRole("link", { name: /Dune/ }).click();
  await expect(rows).toHaveText([/Attic/]);
  answer.resolve();
  await page.clock.fastForward(20_000);
  await expect(rows).toHaveText([/Attic/]);
  expect(await isOnServer(page, dune.id)).toBe(true);
});

test("a removal that the server refuses brings the book back", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const dune = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${dune.id}`);
  await removeBook(page);
  await expect(page.getByText("Your library is empty.")).toBeVisible();
  await lendCopy(page, dune.copies[0]?.id ?? "", { name: "Lena" });
  await page.clock.fastForward(10_000);
  await expect(toasts(page)).toContainText(
    "Dune could not be deleted. A copy is lent out. It can be removed once it is back.",
  );
  await expect(libraryBooks(page)).toHaveText([/Dune/]);
});

test("a copy added before the removal is sent keeps the book", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const dune = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${dune.id}`);
  await removeBook(page);
  await createCopy(page, dune.id);
  await page.clock.fastForward(10_000);
  await expect(toasts(page)).toContainText(
    /^“Dune” stays in the library because it was modified in the meantime\./,
  );
  await expect(libraryBooks(page)).toHaveText([/Dune/]);
});

/** A held book is in no list any more: the way back to it is the history. */
const backToBook = (page: Page, bookId: string) =>
  expect(async () => {
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(bookId), { timeout: 500 });
  }).toPass();

const toLibrary = (page: Page) =>
  page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Library", exact: true })
    .filter({ visible: true })
    .click();

test("the page of a book that is about to go only offers to undo that", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const dune = await createBook(page, { title: "Dune", copy: {} });
  await setStatus(page.request, dune.id, "reading");
  // One page of the book lies behind the one it is removed from.
  await page.goto(`/books/${dune.id}`);
  await toLibrary(page);
  await page.getByRole("link", { name: /Dune/ }).click();
  await removeBook(page);

  const main = page.getByRole("main");
  const undo = main.getByRole("button", { name: /^Undo/ });
  await backToBook(page, dune.id);
  await expect(main).toContainText("Removed “Dune” from the library");
  await expect(main.getByRole("button")).toHaveCount(1);
  await expect(bookContents(page)).toHaveCount(0);
  await undo.click();
  const title = page.getByRole("heading", { name: "Dune", level: 1 });
  await expect(title).toBeFocused();
  await expect(contentsRow(page, "Copy")).toBeVisible();
  // It has nothing left to undo.
  await expect(toasts(page).getByRole("listitem")).toHaveCount(0);

  await toLibrary(page);
  await page.getByRole("link", { name: /Dune/ }).click();
  await removeBook(page);
  await backToBook(page, dune.id);
  await expect(undo).toBeVisible();
  await page.request.delete(`/api/v1/reading/books/${dune.id}`);
  await page.clock.fastForward(10_000);
  await expect(undo).toHaveCount(0);
  await expect(
    main.getByText("This book is not in the library any more."),
  ).toBeVisible();
  await expect(title).toHaveCount(0);
});
test("the page of a book removed with another says so, as its Undo brings both back", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const dune = await createBook(page, { title: "Dune", copy: {} });
  await setStatus(page.request, dune.id, "reading");
  await createBook(page, { title: "Emma", copy: {} });
  // One page of Dune lies behind the one it is removed from.
  await page.goto(`/books/${dune.id}`);
  await toLibrary(page);
  for (const title of ["Dune", "Emma"]) {
    await page.getByRole("link", { name: new RegExp(title) }).click();
    await removeBook(page);
  }
  await backToBook(page, dune.id);
  const main = page.getByRole("main");
  await expect(main).toContainText("Removed 2 books from the library.");
  await main
    .getByRole("button", { name: "Undo: Removed 2 books from the library." })
    .click();
  await toLibrary(page);
  await expect(libraryBooks(page)).toHaveCount(2);
});

test("the head stands at once, and its first stops are the way back, cover, status and main action", async ({
  page,
  isMobile,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto("/library");
  const answer = Promise.withResolvers<void>();
  await page.route(`**/api/v1/books/${book.id}`, async (route) => {
    await answer.promise;
    await route.continue();
  });
  await page.getByRole("link", { name: /Dune/ }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dune");
  answer.resolve();
  const start = page.getByRole("button", { name: "Start reading" });
  await expect(start).toBeVisible();
  test.skip(isMobile, "the keyboard's order is the same");

  const main = page.getByRole("main");
  await main.getByRole("link", { name: "Library" }).focus();
  for (const next of [
    page.getByRole("button", { name: "Choose cover" }),
    page.getByRole("button", { name: /^Status: / }),
    start,
  ]) {
    await page.keyboard.press("Tab");
    await expect(next).toBeFocused();
  }
  await main.getByRole("link", { name: "Library" }).click();
  await expect(page).toHaveURL(/\/library/);
});

for (const language of ["de", "fr", "nl"]) {
  test(`the head fits a narrow phone in ${language}`, async ({ page }) => {
    await page.addInitScript(
      (chosen) => localStorage.setItem("language", chosen),
      language,
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await setupAdmin(page);
    const book = await createBook(page, { title: "Dune", copy: {} });
    await setStatus(page.request, book.id, "abandoned");
    await page.goto(`/books/${book.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const cut = await page.locator(".on-room button").evaluateAll((buttons) =>
      buttons
        .filter((button) => button.checkVisibility())
        .filter(
          (button) =>
            button.scrollWidth > button.clientWidth + 1 ||
            button.getBoundingClientRect().right > window.innerWidth,
        )
        .map((button) => button.textContent),
    );
    expect(cut).toEqual([]);
  });
}
