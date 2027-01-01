import type { Locator, Page } from "@playwright/test";
import sharp from "sharp";
import { buildPdf } from "../../apps/server/src/test/epub.ts";
import {
  addFile,
  createBook,
  createCopy,
  createLocation,
  saveCover,
} from "../catalogue.ts";
import {
  addToBook,
  bookContents,
  bookDetails,
  bookMenu,
  contentsRow,
  detail,
  editDetails,
  expect,
  openDetail,
  rowAction,
  setLanguage,
  setupAdmin,
  test,
} from "../fixtures.ts";
import { lendCopy } from "../loans.ts";
import { dnbOnlyIsbn, unknownIsbn, unreachableIsbn } from "../metadata-stub.ts";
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

/** The place under the title. */
const headLine = (page: Page) =>
  page.getByRole("group", { name: "Where does it stand?" });
/** The button of the place, in the head or in a copy's row. */
const mover = (within: Locator) =>
  within.getByRole("button", { name: /Moves the book\.$|Undo$/ });
/** Waits out the "Undo" that the button offers, so that it opens again. */
const dismissUndo = async (page: Page, line: Locator) => {
  await page.reload();
  await expect(line).not.toContainText("Undo");
};
/** Where the copies stand on the server. */
const placesOnServer = async (page: Page, bookId: string) => {
  const res = await page.request.get(`/api/v1/books/${bookId}`);
  const { copies } = await res.json();
  return copies.map(
    (copy: { location: { path: string[] } | null }) =>
      copy.location?.path.at(-1) ?? null,
  );
};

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
  const line = mover(headLine(page));
  await expect(line).toHaveText("Home › Shelf A");
  await choose(line, "Lake house");
  await expect(line).toHaveText("Moved to Lake houseUndo");
  await expect(line).toBeFocused();
  await expect(mover(bookContents(page))).toHaveText("Lake house");
  await page.reload();
  await expect(line).toHaveText("Lake house");
});

test("Undo brings a copy back to its place, also to none", async ({ page }) => {
  await setupAdmin(page);
  await createLocation(page, "Study");
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  const line = mover(headLine(page));
  const said = headLine(page).getByRole("status");
  await expect(said).toBeAttached();
  await expect(said).toBeEmpty();
  await choose(line, "Study");
  await expect(said).toHaveText("Moved to Study");
  await expect.poll(() => placesOnServer(page, book.id)).toEqual(["Study"]);
  await line.click();
  await expect(said).toHaveText("Now without a place");
  await expect(line).toHaveText("Without a place");
  await expect(line).toBeFocused();
  await expect.poll(() => placesOnServer(page, book.id)).toEqual([null]);
});

test("a move to a place that is gone brings the old place back", async ({
  page,
}) => {
  await setupAdmin(page);
  const shelf = await createLocation(page, "Shelf A");
  const gone = await createLocation(page, "Attic");
  const book = await createBook(page, {
    title: "Dune",
    copy: { locationId: shelf.id },
  });
  await page.goto(`/books/${book.id}`);
  const line = mover(headLine(page));
  await line.click();
  const attic = page.getByRole("treeitem", { name: "Attic" });
  await expect(attic).toBeVisible();
  await page.request.delete(`/api/v1/locations/${gone.id}`);
  await attic.click();
  await expect(
    page.getByText("This place is gone. The book stays put: Shelf A."),
  ).toBeVisible();
  await expect(line).toHaveText("Shelf A");
  await page.setViewportSize({ width: 360, height: 800 });
  const button = await line.boundingBox();
  const reason = await headLine(page).getByRole("alert").boundingBox();
  expect(reason?.y).toBeGreaterThanOrEqual(
    (button?.y ?? 0) + (button?.height ?? 0),
  );
});

test("a move without a connection is refused and the place stays", async ({
  page,
  context,
}) => {
  await setupAdmin(page);
  await createLocation(page, "Study");
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  const line = mover(headLine(page));
  await line.click();
  const study = page.getByRole("treeitem", { name: "Study" });
  await expect(study).toBeVisible();
  await context.setOffline(true);
  await study.click();
  await expect(headLine(page).getByRole("alert")).toBeVisible();
  await expect(line).toHaveText("Without a place");
  await context.setOffline(false);
});

test("a place whose removal can still be undone is not offered", async ({
  page,
}) => {
  await setupAdmin(page);
  const attic = await createLocation(page, "Attic");
  await createLocation(page, "Study");
  const book = await createBook(page, {
    title: "Dune",
    copy: { locationId: attic.id },
  });
  await page.goto(`/books/${book.id}`);
  const line = mover(headLine(page));
  // Makes "Attic" one of the places used lately.
  await choose(line, "Study");
  await expect.poll(() => placesOnServer(page, book.id)).toEqual(["Study"]);
  await dismissUndo(page, line);
  await choose(line, "Attic");
  await expect.poll(() => placesOnServer(page, book.id)).toEqual(["Attic"]);
  await dismissUndo(page, line);
  await choose(line, "Study");
  await expect.poll(() => placesOnServer(page, book.id)).toEqual(["Study"]);
  await page.goto("/library?view=shelves");
  await page
    .getByRole("button", { name: "More for Attic", exact: true })
    .click();
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Undo: Attic deleted." }),
  ).toBeVisible();
  // Within the app, which alone remembers what is being deleted.
  await page.getByRole("link", { name: /Dune/ }).click();
  await line.click();
  await expect(
    page.getByRole("treeitem", { name: "Without a place" }),
  ).toBeVisible();
  await expect(page.getByRole("treeitem", { name: "Attic" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Attic" })).toBeHidden();
});

test("only the copy pressed moves, and the last of two quick choices stays", async ({
  page,
}) => {
  await setupAdmin(page);
  const cellar = await createLocation(page, "Cellar");
  const attic = await createLocation(page, "Attic");
  await createLocation(page, "Study");
  await createLocation(page, "Hall");
  const book = await createBook(page, {
    title: "Dune",
    copy: { locationId: cellar.id },
  });
  await createCopy(page, book.id, { locationId: attic.id });
  await page.goto(`/books/${book.id}`);
  const release = Promise.withResolvers<void>();
  await page.route("**/copies/*", async (route) => {
    await release.promise;
    await route.continue();
  });
  const rows = bookContents(page).getByRole("listitem");
  const first = mover(rows.nth(0));
  await choose(first, "Study");
  await expect(first).toContainText("Moved to Study");
  await first.click();
  await expect(first).toHaveText("Cellar");
  await choose(first, "Hall");
  release.resolve();
  await expect
    .poll(() => placesOnServer(page, book.id))
    .toEqual(["Hall", "Attic"]);
  await expect(mover(rows.nth(1))).toHaveText("Attic");
});

test("It is here now makes a copy at its place, which Undo takes back", async ({
  page,
}) => {
  await setupAdmin(page);
  await createLocation(page, "Study");
  const book = await createBook(page, { title: "Dune", wantToRead: true });
  await page.goto(`/books/${book.id}`);
  await page.getByRole("button", { name: "It is here now" }).click();
  await page.getByRole("treeitem", { name: "Study" }).click();
  await expect.poll(() => placesOnServer(page, book.id)).toEqual(["Study"]);
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(removedCopy(page)).toBeVisible();
});

test("moving a copy to a new place inside a room", async ({ page }) => {
  await setupAdmin(page);
  await createLocation(page, "Room");
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  const line = mover(headLine(page));
  await choose(line, "Room");
  await expect.poll(() => placesOnServer(page, book.id)).toEqual(["Room"]);
  await page.reload();
  await line.click();
  // The places chosen before are offered on top, but not the one chosen now.
  await expect(page.getByRole("group", { name: "Used lately" })).toBeHidden();
  await page
    .getByRole("combobox", { name: "Find or add a place" })
    .fill("New shelf");
  await page.getByRole("treeitem", { name: "Add “New shelf” in Room" }).click();
  await expect(line).toContainText("Moved to New shelf");
  await expect.poll(() => placesOnServer(page, book.id)).toEqual(["New shelf"]);
  await page.reload();
  await expect(line).toHaveText("Room › New shelf");
  await choose(line, "Without a place");
  await expect.poll(() => placesOnServer(page, book.id)).toEqual([null]);
  await page.reload();
  await line.click();
  await page
    .getByRole("group", { name: "Used lately" })
    .getByRole("button", { name: "New shelf" })
    .click();
  await expect.poll(() => placesOnServer(page, book.id)).toEqual(["New shelf"]);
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
  const detailsHeight = async () =>
    (await bookDetails(page).boundingBox())?.height;
  const height = await detailsHeight();
  await rowAction(page, rows.first(), "Remove this copy");
  await expect(removedCopy(page, leavesWithIt)).toBeVisible();
  for (const change of changes) await expect(change).toHaveCount(0);
  expect(await top()).toBe(before);
  await expect(bookDetails(page).getByRole("definition").first()).toContainText(
    "Dune",
  );
  await expect(bookDetails(page).getByRole("button")).toHaveCount(0);
  expect(await detailsHeight()).toBe(height);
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
  await addToBook(page, "An e-book");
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
  for (const fact of ["1983", "536", "English"]) {
    await expect(
      bookDetails(page).getByText(fact, { exact: true }),
    ).toBeVisible();
  }

  const unknown = await createBook(page, {
    title: "Codex",
    language: "xx",
    copy: {},
  });
  await page.goto(`/books/${unknown.id}`);
  await expect(
    bookDetails(page).getByText("xx", { exact: true }),
  ).toBeVisible();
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
  const pages = await openDetail(page, "Pages");
  await pages.fill("100");
  await pages.press("Enter");
  await expect(
    bookDetails(page).getByText("You have read to page 200 already."),
  ).toBeVisible();
  await expect(pages).toHaveValue("100");
});

test("a book's length is asked for only once wanted", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  const details = bookDetails(page);
  await expect(detail(page, "Title")).toBeVisible();
  await expect(details.getByRole("group", { name: "Length" })).toHaveCount(0);

  const add = details.getByRole("button", { name: "Add listening length" });
  await add.click();
  const length = details.getByRole("group", { name: "Length" });
  await expect(length.getByLabel("Hours")).toBeFocused();
  await expect(
    details.getByText("For an audiobook you listen to outside Hootshelf."),
  ).toBeVisible();
  await expect(add).toHaveCount(0);
});

test("a book's length is set, shown and cleared", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  const details = bookDetails(page);
  await details.getByRole("button", { name: "Add listening length" }).click();
  const length = details.getByRole("group", { name: "Length" });
  await length.getByLabel("Hours").fill("10");
  await length.getByLabel("Minutes").fill("5");
  await length.getByLabel("Minutes").press("Enter");
  await expect(detail(page, "Length")).toContainText("10 h 5 min");
  await expect(detail(page, "Length")).toBeFocused();
  await expect(
    page.getByRole("img", { name: "10 h 5 min to listen to" }),
  ).toBeVisible();

  await detail(page, "Length").click();
  await expect(length.getByLabel("Hours")).toHaveValue("10");
  await expect(length.getByLabel("Minutes")).toHaveValue("5");
  await length.getByLabel("Hours").fill("");
  await length.getByLabel("Minutes").fill("");
  await page.getByRole("heading", { name: "Dune" }).click();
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
  const language = detail(page, "Language");
  await expect(language).toHaveText("German");
  await language.click();
  await page.getByRole("option", { name: "French" }).click();
  await expect(language).toHaveText("French");
  await expect
    .poll(async () => {
      const saved = await page.request.get(`/api/v1/books/${book.id}`);
      return (await saved.json()).language;
    })
    .toBe("fr");
});

test("a book's language outside the list is kept", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Heidi",
    language: "gsw",
    copy: {},
  });
  await page.goto(`/books/${book.id}`);
  await expect(detail(page, "Language")).toHaveText(/^(gsw|Swiss German)$/);
  await detail(page, "Language").click();
  await expect(
    page
      .getByRole("group", { name: "All languages" })
      .getByRole("option", { name: /^(gsw|Swiss German)$/ }),
  ).toHaveAttribute("aria-selected", "true");
});

test("a detail is changed where it is read, and goes alone", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  await expect(detail(page, "Title")).toHaveAccessibleName(
    "Title, Dune. Changes the value.",
  );
  await expect(detail(page, "Subtitle")).toContainText("Add a subtitle");
  await page.request.patch(`/api/v1/books/${book.id}`, {
    data: { title: "Dune, says Ben" },
  });

  const sent: unknown[] = [];
  page.on("request", (request) => {
    if (request.method() === "PATCH") sent.push(request.postDataJSON());
  });
  let year = await openDetail(page, "Published");
  await year.fill("2005");
  await year.press("Enter");
  await expect(detail(page, "Published")).toContainText("2005");
  await expect(detail(page, "Published")).toBeFocused();
  await expect(detail(page, "Title")).toContainText("Dune, says Ben");
  expect(sent).toEqual([{ publishedYear: 2005 }]);

  year = await openDetail(page, "Published");
  await year.fill("1999");
  await year.press("Escape");
  await expect(detail(page, "Published")).toContainText("2005");
  await expect(detail(page, "Published")).toBeFocused();
  expect(sent).toHaveLength(1);

  await bookDetails(page)
    .getByRole("button", { name: "Undo: Published" })
    .click();
  await expect(detail(page, "Published")).toContainText("Add the year");
  await expect(detail(page, "Published")).toBeFocused();
  expect(sent[1]).toEqual({ publishedYear: null });
});

test("a refused detail stays in its field with the reason", async ({
  page,
}) => {
  await setupAdmin(page);
  const other = await createBook(page, {
    title: "The Name of the Rose",
    isbns: ["9780156001311"],
    copy: {},
  });
  const book = await createBook(page, {
    title: "Middlemarch",
    authors: ["George Eliot"],
    pageCount: 536,
    copy: {},
  });
  await page.goto(`/books/${book.id}`);
  const details = bookDetails(page);

  const refused = async (label: string, text: string, reason: string) => {
    const field = await openDetail(page, label);
    await field.fill(text);
    await field.press("Enter");
    await expect(details.getByText(reason)).toBeVisible();
    await expect(field).toHaveValue(text);
    await expect(field).toHaveAccessibleDescription(
      new RegExp(reason.replace(/[\\.?]/g, "\\$&")),
    );
    await field.press("Escape");
    await expect(details.getByText(reason)).toHaveCount(0);
  };
  await refused("Title", "", "A book needs a title.");
  await refused("Pages", "many", "Enter a number of pages.");
  await refused("Published", "soon", "Enter a year, such as 2005.");

  await details.getByRole("button", { name: "Remove George Eliot" }).click();
  await expect(details.getByText("A book needs an author.")).toBeVisible();
  await expect(
    details.getByRole("button", { name: /^Authors, George Eliot/ }),
  ).toBeVisible();

  await details.getByRole("button", { name: /^ISBN, / }).click();
  const isbn = details.getByRole("textbox", { name: "ISBN" });
  await isbn.fill("9780156001311");
  await isbn.press("Enter");
  await expect(
    details.getByText("This ISBN belongs to The Name of the Rose."),
  ).toBeVisible();
  await details.getByRole("link", { name: "Open that book" }).click();
  await expect(page).toHaveURL(new RegExp(`/books/${other.id}$`));
});

test("names are added and taken out, and the sort name follows", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Good Omens",
    authors: ["Terry Pratchett"],
    copy: {},
  });
  await page.goto(`/books/${book.id}`);
  const details = bookDetails(page);
  await details.getByRole("button", { name: /^Authors, Add/ }).click();
  const added = details.getByRole("textbox", { name: "Authors" });
  await added.fill("Neil Gaiman");
  await added.press("Enter");
  await expect(
    details.getByRole("button", { name: "Remove Neil Gaiman" }),
  ).toBeVisible();

  await details.getByRole("button", { name: "Remove Terry Pratchett" }).click();
  await expect(detail(page, "Sorted under")).toContainText("Gaiman, Neil");
  await expect(
    details.getByRole("button", { name: /^Authors, Add/ }),
  ).toBeFocused();
});

test("a description takes new lines and is saved when the field is left", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  const field = await openDetail(page, "Description");
  await field.fill("Sand.");
  await field.press("Enter");
  await field.pressSequentially("More sand.");
  await expect(field).toHaveValue("Sand.\nMore sand.");
  await page.getByRole("heading", { name: "Dune" }).click();
  await expect(detail(page, "Description")).toContainText("More sand.");

  const again = await openDetail(page, "Subtitle");
  await again.fill("A desert planet");
  await page.goto("/library");
  await page.goto(`/books/${book.id}`);
  await expect(detail(page, "Subtitle")).toContainText("A desert planet");
});

test("genre, language and series are picked, and a series comes back by name", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);

  await detail(page, "Language").click();
  await page.getByRole("option", { name: "French" }).click();
  await expect(detail(page, "Language")).toContainText("French");
  await expect(detail(page, "Language")).toBeFocused();
  await detail(page, "Language").click();
  await page.getByRole("option", { name: "Other…" }).click();
  const code = bookDetails(page).getByRole("textbox", {
    name: "Language code",
  });
  await expect(code).toBeFocused();
  await code.fill("ca");
  await code.press("Enter");
  await expect(detail(page, "Language")).toContainText("Catalan");

  await detail(page, "Series").click();
  await page.getByRole("combobox", { name: "Series" }).fill("Arrakis");
  await page.getByRole("option", { name: 'Create "Arrakis"' }).click();
  await expect(detail(page, "Series")).toContainText("Arrakis");
  const number = await openDetail(page, "Number");
  await number.fill("1,5");
  await number.press("Enter");
  await expect(detail(page, "Number")).toContainText("1.5");

  await detail(page, "Series").click();
  await page.getByRole("option", { name: "Clear series" }).click();
  await expect(detail(page, "Series")).toContainText("Add to a series");
  await bookDetails(page).getByRole("button", { name: "Undo: Series" }).click();
  await expect(detail(page, "Series")).toContainText("Arrakis");
  await expect(detail(page, "Number")).toContainText("1.5");
});

test("details are compared with the catalogues, and taken one at a time", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Another title",
    isbns: [dnbOnlyIsbn],
    copy: {},
  });
  await page.request.patch(`/api/v1/books/${book.id}`, {
    data: { subtitle: "My own subtitle" },
  });
  await page.goto(`/books/${book.id}`);
  const details = bookDetails(page);
  await details
    .getByRole("button", { name: "Compare with the catalogue" })
    .click();
  await expect(details.getByText(/^\d+ differences?$/)).toBeVisible();
  await expect(detail(page, "Title")).toContainText("Another title");

  const title = details.getByRole("group", { name: "Title", exact: true });
  await title.getByRole("button", { name: "Take it" }).click();
  await expect(detail(page, "Title")).toContainText("Der Teepalast");
  await expect(title.getByRole("button", { name: "Take it" })).toHaveCount(0);
  await expect(detail(page, "Title")).toBeFocused();
  await details.getByRole("button", { name: "Undo: Title" }).click();
  await expect(detail(page, "Title")).toContainText("Another title");
  await title.getByRole("button", { name: "Take it" }).click();
  await expect(detail(page, "Title")).toContainText("Der Teepalast");

  const first = details.getByRole("button", { name: "Keep mine" }).first();
  const count = await details
    .getByRole("button", { name: "Keep mine" })
    .count();
  const label = await details
    .getByRole("group")
    .first()
    .getAttribute("aria-label");
  await first.click();
  await expect(details.getByRole("button", { name: "Keep mine" })).toHaveCount(
    count - 1,
  );
  await expect.poll(() => focusedRow(page)).toBe(label);
  await page.reload();
  await expect(detail(page, "Title")).toContainText("Der Teepalast");
});

const focusedRow = (page: Page) =>
  page.evaluate(
    () =>
      document.activeElement?.closest("[data-row]")?.querySelector("dt")
        ?.textContent,
  );

const serverBook = async (page: Page, bookId: string) =>
  (await page.request.get(`/api/v1/books/${bookId}`)).json();

test("a comparison says when no catalogue knows the book or none answers", async ({
  page,
}) => {
  await setupAdmin(page);
  for (const [isbn, answer] of [
    [unknownIsbn, "The catalogues do not know this book."],
    [unreachableIsbn, "The catalogues cannot be reached right now."],
  ] as const) {
    const book = await createBook(page, {
      title: isbn,
      isbns: [isbn],
      copy: {},
    });
    await page.goto(`/books/${book.id}`);
    await bookDetails(page)
      .getByRole("button", { name: "Compare with the catalogue" })
      .click();
    await expect(bookDetails(page).getByText(answer)).toBeVisible();
  }
});

test("a renamed name keeps the focus, and no name is added twice", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Good Omens",
    authors: ["Terry Pratchet"],
    isbns: ["9780060853983"],
    copy: {},
  });
  await page.goto(`/books/${book.id}`);
  const details = bookDetails(page);
  await details.getByRole("button", { name: /^Authors, Terry/ }).click();
  const field = details.getByRole("textbox", { name: "Authors" });
  await field.fill("Terry Pratchett");
  await field.press("Enter");
  const renamed = details.getByRole("button", {
    name: /^Authors, Terry Pratchett\./,
  });
  await expect(renamed).toBeFocused();

  const sent: unknown[] = [];
  page.on("request", (request) => {
    if (request.method() === "PATCH") sent.push(request.postDataJSON());
  });
  for (const [label, text] of [
    ["Authors", "Terry Pratchett"],
    ["ISBN", "978-0-06-085398-3"],
  ] as const) {
    await details
      .getByRole("button", { name: new RegExp(`^${label}, Add`) })
      .click();
    const added = details.getByRole("textbox", { name: label });
    await added.fill(text);
    await added.press("Enter");
    await expect(added).toHaveCount(0);
  }
  await expect(renamed).toHaveCount(1);
  await expect(details.getByRole("button", { name: /^ISBN, 978/ })).toHaveCount(
    1,
  );
  expect(sent).toEqual([]);
});

test("the last narrator's row stays while it can be brought back", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.request.patch(`/api/v1/books/${book.id}`, {
    data: { narrators: ["Simon Vance"] },
  });
  await page.goto(`/books/${book.id}`);
  const details = bookDetails(page);
  await details.getByRole("button", { name: "Remove Simon Vance" }).click();
  await expect(
    details.getByRole("button", { name: "Remove Simon Vance" }),
  ).toHaveCount(0);
  await details.getByRole("button", { name: "Undo: Read by" }).click();
  await expect(
    details.getByRole("button", { name: "Remove Simon Vance" }),
  ).toBeVisible();
});

test("offline, a change and a comparison fail at once and keep what was typed", async ({
  page,
  context,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Dune",
    authors: ["Frank Herbert"],
    isbns: [dnbOnlyIsbn],
    copy: {},
  });
  await page.goto(`/books/${book.id}`);
  const details = bookDetails(page);
  const compare = details.getByRole("button", {
    name: "Compare with the catalogue",
  });
  await expect(compare).toBeVisible();
  await context.setOffline(true);

  await details.getByRole("button", { name: /^Authors, Frank/ }).click();
  const field = details.getByRole("textbox", { name: "Authors" });
  await field.fill("Brian Herbert");
  await field.press("Enter");
  await expect(field).toHaveAccessibleDescription(/./);
  await expect(field).toHaveValue("Brian Herbert");
  await expect(field).toBeEditable();
  await field.press("Escape");

  await compare.click();
  await expect(details.getByRole("alert")).toBeVisible();
  await expect(compare).not.toHaveAttribute("aria-busy", "true");
});

/** The page's first change gets no answer. */
const holdFirstChange = (page: Page) =>
  page.evaluate(() => {
    const send = window.fetch;
    let held = false;
    window.fetch = (input, init) => {
      if (held || init?.method !== "PATCH") return send(input, init);
      held = true;
      return new Promise((resolve, reject) => {
        window.addEventListener("answer", () => resolve(send(input, init)), {
          once: true,
        });
        window.addEventListener("refuse", () => reject(new TypeError()), {
          once: true,
        });
      });
    };
  });

test("two details changed quickly are sent one after the other", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  await holdFirstChange(page);
  const subtitle = await openDetail(page, "Subtitle");
  await subtitle.fill("A desert planet");
  await subtitle.press("Enter");
  const year = await openDetail(page, "Published");
  await year.fill("1965");
  await year.press("Enter");
  await page.evaluate(() => window.dispatchEvent(new Event("answer")));
  await expect(detail(page, "Subtitle")).toContainText("A desert planet");
  await expect(detail(page, "Published")).toContainText("1965");
});

test("leaving the page sends the open field, also behind an unanswered change", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Dune",
    authors: ["Frank Herbert"],
    copy: {},
  });
  await page.goto(`/books/${book.id}`);
  const openAuthor = async (name: string) => {
    await bookDetails(page)
      .getByRole("button", { name: new RegExp(`^Authors, ${name}`) })
      .click();
    return bookDetails(page).getByRole("textbox", { name: "Authors" });
  };
  await (await openAuthor("Frank")).fill("Brian Herbert");
  await page.goto("/library");
  await expect
    .poll(async () => (await serverBook(page, book.id)).authors)
    .toEqual(["Brian Herbert"]);

  await page.goto(`/books/${book.id}`);
  await holdFirstChange(page);
  const subtitle = await openDetail(page, "Subtitle");
  await subtitle.fill("A desert planet");
  await subtitle.press("Enter");
  await (await openAuthor("Brian")).fill("Kevin Anderson");
  await page.goto("/library");
  await expect
    .poll(async () => (await serverBook(page, book.id)).authors)
    .toEqual(["Kevin Anderson"]);
});

test("a refusal that comes after the book was left is said", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  await holdFirstChange(page);
  await detail(page, "Language").click();
  await page.getByRole("option", { name: "French" }).click();
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Library" })
    .click();
  await expect(bookDetails(page)).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("refuse")));
  await expect(toasts(page)).toContainText("Language was not saved.");
});

test("the head's menu leads to the book's details", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Notes", copy: {} });
  await page.goto(`/books/${book.id}`);
  await editDetails(page);
  await expect(detail(page, "Title")).toBeFocused();
  await expect(detail(page, "Title")).toBeInViewport();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    bookDetails(page).getByRole("button", {
      name: "Compare with the catalogue",
    }),
  ).toHaveCount(0);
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
    page.getByRole("button", { name: /Moves the book\.$/ }).first(),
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

async function openPlaces(page: Page) {
  await mover(headLine(page)).click();
  return page.getByRole("combobox", { name: "Find or add a place" });
}

test("the tree of places works with the keyboard", async ({ page }) => {
  await setupAdmin(page);
  const home = await createLocation(page, "Home");
  const study = await createLocation(page, "Study", home.id);
  await createLocation(page, "Top shelf", study.id);
  const cellar = await createLocation(page, "Cellar");
  const book = await createBook(page, {
    title: "Dune",
    copy: { locationId: cellar.id },
  });
  await page.goto(`/books/${book.id}`);
  const line = mover(headLine(page));
  await line.focus();
  await page.keyboard.press("Enter");
  const search = page.getByRole("combobox", { name: "Find or add a place" });
  await search.click();
  const places = page.getByRole("treeitem");
  await expect(places).toHaveText(["Without a place", "Home", "Cellar"]);
  await expect(page.getByRole("treeitem", { name: "Cellar" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  // From Cellar up to Home, open it, down to Study, open and close it again.
  for (const key of ["ArrowUp", "ArrowRight"]) await search.press(key);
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
  await expect(places).toHaveText([
    "Home",
    "Study",
    "Top shelf",
    "Add “top”",
    "Add “top” in Cellar",
  ]);
  await search.fill("nothing");
  await expect(places).toHaveText(["Add “nothing”", "Add “nothing” in Cellar"]);
  await search.press("Escape");
  await expect(search).toBeHidden();
  await expect(line).toBeFocused();
  await line.press("Enter");
  await search.fill("shelf");
  await search.press("Enter");
  await expect(search).toBeHidden();
  await expect.poll(() => placesOnServer(page, book.id)).toEqual(["Top shelf"]);
});

test("another choice drops a place that is still being made", async ({
  page,
}) => {
  await setupAdmin(page);
  await createLocation(page, "Study");
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  const release = Promise.withResolvers<void>();
  await page.route("**/api/v1/locations", async (route) => {
    if (route.request().method() === "POST") await release.promise;
    await route.continue();
  });
  const search = await openPlaces(page);
  await search.fill("Attic");
  const add = page.getByRole("treeitem", { name: "Add “Attic”" });
  await add.click();
  await expect(add).toHaveAttribute("aria-busy", "true");
  await search.fill("");
  await page.getByRole("treeitem", { name: "Study" }).click();
  const made = page.waitForResponse(
    (res) => res.request().method() === "POST" && res.status() === 201,
  );
  release.resolve();
  await made;
  await expect.poll(() => placesOnServer(page, book.id)).toEqual(["Study"]);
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
  const search = await openPlaces(page);
  await expect(
    page.getByRole("group", { name: "Used lately" }).getByRole("button"),
  ).toHaveCount(2);
  for (const name of ["Shelf 1, Study", "Shelf 1, Cellar"]) {
    await expect(page.getByRole("button", { name })).toBeVisible();
  }
  await search.fill("Shelf 1");
  await expect(
    page.getByRole("treeitem", { name: "Add “Shelf 1”", exact: true }),
  ).toBeVisible();
});

test("another copy gets its place, then its format and note, and can be undone", async ({
  page,
}) => {
  await setupAdmin(page);
  await createLocation(page, "Study");
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  const contents = bookContents(page);
  const rows = contents.getByRole("listitem");
  await addToBook(page, "Another copy");
  await page.getByRole("treeitem", { name: "Study" }).click();
  await expect(rows).toHaveCount(2);
  const made = rows.filter({ hasText: "Study" });
  await expect(made.getByRole("button", { name: "Undo" })).toBeVisible();
  await made.getByRole("button", { name: "Format: Copy" }).click();
  await page.getByRole("menuitemradio", { name: "Hardcover" }).click();
  await made.getByRole("button", { name: "Add a note" }).click();
  await made.getByRole("textbox", { name: "Note (optional)" }).fill("Signed");
  await page.keyboard.press("Enter");
  await expect(made.getByRole("button", { name: /^Signed/ })).toBeFocused();
  await page.reload();
  await expect(
    made.getByRole("button", { name: "Format: Hardcover" }),
  ).toBeVisible();
  await expect(made.getByRole("button", { name: /^Signed/ })).toBeVisible();

  await addToBook(page, "Another copy");
  await page.getByRole("treeitem", { name: "Without a place" }).click();
  await expect(rows).toHaveCount(3);
  await contents.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(rows.filter({ hasText: "Copy removed" })).toBeVisible();
});

test("a second copy is not asked for while one is being made", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  const release = Promise.withResolvers<void>();
  await page.route("**/copies", async (route) => {
    await release.promise;
    await route.continue();
  });
  const add = bookContents(page).getByRole("button", {
    name: "Add",
    exact: true,
  });
  await addToBook(page, "Another copy");
  await page.getByRole("treeitem", { name: "Without a place" }).click();
  await expect(add).toHaveAttribute("aria-busy", "true");
  await expect(add).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu")).toBeHidden();
  release.resolve();
  await expect(bookContents(page).getByRole("listitem")).toHaveCount(2);
  await add.click();
  await expect(page.getByRole("menu")).toBeVisible();
});

test("the focus goes on to the place when a new copy's Undo ends", async ({
  page,
}) => {
  await page.clock.install();
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  await addToBook(page, "Another copy");
  await page.getByRole("treeitem", { name: "Without a place" }).click();
  const made = bookContents(page).getByRole("listitem").nth(1);
  await made.getByRole("button", { name: "Undo" }).focus();
  await page.clock.fastForward(10_000);
  await expect(mover(made)).toBeFocused();
});

test("format and note of a copy are sent one after the other", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  const release = Promise.withResolvers<void>();
  let sent = 0;
  await page.route("**/copies/*", async (route) => {
    sent++;
    await release.promise;
    await route.continue();
  });
  const row = bookContents(page).getByRole("listitem");
  await row.getByRole("button", { name: "Format: Copy" }).click();
  await page.getByRole("menuitemradio", { name: "Hardcover" }).click();
  await row.getByRole("button", { name: "Add a note" }).click();
  await row.getByRole("textbox", { name: "Note (optional)" }).fill("Signed");
  await page.keyboard.press("Enter");
  await expect.poll(() => sent).toBe(1);
  release.resolve();
  await expect.poll(() => sent).toBe(2);
});

test("the add menu offers only what the book lacks", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Dune", copy: {} });
  await page.goto(`/books/${book.id}`);
  const add = bookContents(page).getByRole("button", {
    name: "Add",
    exact: true,
  });
  await add.click();
  await expect(page.getByRole("menuitem")).toHaveText([
    "An e-book",
    "An audiobook",
    "Another copy",
  ]);
  await page.keyboard.press("Escape");
  await expect(add).toBeFocused();
  await addFile(page, book.id, {
    name: "dune.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(buildPdf()),
  });
  await page.reload();
  await add.click();
  await expect(page.getByRole("menuitem")).toHaveText([
    "An audiobook",
    "Another copy",
  ]);
});

test("the books beside this one stand under its place", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a narrow window has no room for them");
  await setupAdmin(page);
  const shelf = await createLocation(page, "Shelf");
  const copy = { locationId: shelf.id };
  await createBook(page, { title: "Emma", authors: ["Austen"], copy });
  const book = await createBook(page, {
    title: "Dune",
    authors: ["Herbert"],
    copy,
  });
  await page.goto(`/books/${book.id}`);
  await page.getByRole("link", { name: "Emma" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Emma");
});

test("the row of neighbours has its room early and keeps its books", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a narrow window has no room for them");
  await setupAdmin(page);
  const shelf = await createLocation(page, "Shelf");
  await createLocation(page, "Study");
  const copy = { locationId: shelf.id };
  await createBook(page, { title: "Emma", authors: ["Austen"], copy });
  const book = await createBook(page, {
    title: "Dune",
    authors: ["Herbert"],
    copy,
  });
  let release = Promise.withResolvers<void>();
  await page.route("**/books/shelves*", async (route) => {
    await release.promise;
    await route.continue();
  });
  await page.goto(`/books/${book.id}`);
  const below = page.getByRole("heading", { name: "Copies and files" });
  const line = mover(headLine(page));
  await expect(line).toBeVisible();
  await expect(below).toBeVisible();
  const before = await below.boundingBox();
  release.resolve();
  const emma = page.getByRole("link", { name: "Emma" });
  await expect(emma).toBeVisible();
  expect((await below.boundingBox())?.y).toBe(before?.y);

  release = Promise.withResolvers<void>();
  await choose(line, "Study");
  await expect.poll(() => placesOnServer(page, book.id)).toContain("Study");
  await expect(emma).toBeVisible();
  release.resolve();
  await expect(emma).toBeHidden();
  expect((await below.boundingBox())?.y).toBe(before?.y);
});

test("a lent copy and a narrow window have no neighbours", async ({ page }) => {
  await setupAdmin(page);
  const shelf = await createLocation(page, "Shelf");
  const copy = { locationId: shelf.id };
  await createBook(page, { title: "Emma", authors: ["Austen"], copy });
  const lent = await createBook(page, { title: "Dune", copy });
  await lendCopy(page, lent.copies[0]?.id ?? "", { name: "Lena" });
  const home = await createBook(page, { title: "Momo", copy });
  let asked = 0;
  page.on("request", (request) => {
    if (request.url().includes("/books/shelves")) asked++;
  });
  const emma = page.getByRole("link", { name: "Emma" });
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.goto(`/books/${lent.id}`);
  await expect(
    page.getByRole("button", { name: /^Lena has it/ }),
  ).toBeVisible();
  await expect(emma).toBeHidden();
  await page.setViewportSize({ width: 600, height: 800 });
  await page.goto(`/books/${home.id}`);
  await expect(mover(headLine(page))).toHaveText("Shelf");
  await page.waitForLoadState("networkidle");
  await expect(emma).toBeHidden();
  expect(asked).toBe(0);
});

for (const [language, start, lend] of [
  ["en", "Start reading", "Lend"],
  ["de", "Lesen beginnen", "Verleihen"],
] as const) {
  test(`the head's buttons stand in one row at 360 px (${language})`, async ({
    page,
  }) => {
    await setupAdmin(page);
    await setLanguage(page, language);
    const book = await createBook(page, { title: "Dune", copy: {} });
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto(`/books/${book.id}`);
    const topOf = async (name: string) =>
      (
        await page
          .getByRole("button", { name, exact: true })
          .first()
          .boundingBox()
      )?.y;
    await expect(
      page.getByRole("button", { name: lend, exact: true }).first(),
    ).toBeVisible();
    const top = await topOf(start);
    expect(await topOf(lend)).toBe(top);
    expect(await topOf(language === "en" ? "More" : "Mehr")).toBe(top);
  });
}

test("the place line says who has a lent book and where it belongs", async ({
  page,
}) => {
  await setupAdmin(page);
  const shelf = await createLocation(page, "Big shelf");
  const book = await createBook(page, {
    title: "Dune",
    copy: { locationId: shelf.id },
  });
  await lendCopy(page, book.copies[0]?.id ?? "", { name: "Lena" });
  await page.goto(`/books/${book.id}`);
  await page
    .getByRole("button", { name: "Lena has it. It belongs on Big shelf." })
    .click();
  await expect(
    page.getByRole("heading", { name: "Copies and files" }),
  ).toBeFocused();
});
