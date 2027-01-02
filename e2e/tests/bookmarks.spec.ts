import type { Page } from "@playwright/test";
import { buildEpub } from "../../apps/server/src/test/epub.ts";
import { addFile, createBook, importAudiobook } from "../catalogue.ts";
import {
  createMember,
  expect,
  openAccountMenu,
  setupAdmin,
  test,
} from "../fixtures.ts";
import { openPlayer } from "../player-view.ts";
import { toasts } from "../toast.ts";

const chapter = (number: number, title: string) => ({
  href: `text/ch${number}.xhtml`,
  title,
  body: `<h1>${title}</h1>${Array.from(
    { length: 16 },
    (_, i) =>
      `<p>${title}, paragraph ${i + 1}. The quick brown fox jumps over the lazy dog across many lines of prose so each chapter spans several pages.</p>`,
  ).join("")}`,
});

const epub = {
  name: "book.epub",
  mimeType: "application/epub+zip",
  buffer: Buffer.from(
    buildEpub({
      title: "Emma",
      chapters: [chapter(1, "Arrivals"), chapter(2, "The Ferry")],
    }),
  ),
};

const progress = (page: Page) => page.getByTestId("reader-progress");

test("bookmarking a page in the browser and finding it again", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Emma",
    pageCount: 120,
    copy: {},
  });
  const added = await addFile(page, book.id, epub);
  await page.goto(`/read/${added.files[0]?.id}`);
  await page.getByRole("button", { name: "Just looking" }).click();
  await expect(progress(page)).toHaveText("Page 1 of 120");

  await page.getByRole("button", { name: "Next page" }).click();
  await expect(progress(page)).not.toHaveText("Page 1 of 120");
  const marked = (await progress(page).textContent()) ?? "";

  await page.getByRole("button", { name: "Bookmark this page" }).click();
  const remove = page.getByRole("button", { name: "Remove bookmark" });
  await expect(remove).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Add note" }).click();
  // Typed, not filled: the field has to hold the cursor by itself.
  const note = page.getByLabel("Your note");
  await expect(note).toBeFocused();
  await page.keyboard.type("Look this up");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(note).toBeHidden();
  await expect(remove).toBeFocused();

  // It stays after a reload, and only on its page.
  await page.reload();
  await expect(progress(page)).toHaveText(marked);
  await expect(remove).toBeVisible();
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(
    page.getByRole("button", { name: "Bookmark this page" }),
  ).toBeVisible();

  // From another chapter back to it.
  // The reader ignores a jump while it is still turning the page.
  await expect(async () => {
    await page.getByRole("button", { name: "Contents" }).click();
    await page.getByRole("button", { name: /Arrivals/ }).click();
    await expect(progress(page)).toHaveText("Page 1 of 120", { timeout: 1000 });
  }).toPass();
  await expect(
    page.getByRole("button", { name: /^Back to page/ }),
  ).toBeVisible();
  const later = (await progress(page).textContent()) ?? "";
  await page.getByRole("button", { name: "Contents" }).click();
  const dialog = page.getByRole("dialog", { name: "Contents" });
  await dialog.getByRole("button", { name: "Saved" }).click();
  await expect(
    dialog.getByRole("button", { name: "Look this up" }),
  ).toBeVisible();
  await dialog.getByRole("listitem").getByRole("button").first().click();
  await expect(progress(page)).toHaveText(marked);
  await expect(remove).toBeVisible();

  await remove.click();
  await expect(
    page.getByRole("button", { name: "Bookmark this page" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(remove).toBeVisible();

  // The book's page lists it, takes its note on the entry and leads there.
  await page.goto(`/books/${book.id}`);
  const list = page.getByRole("region", { name: "Highlights and bookmarks" });
  await list.getByRole("button", { name: "Look this up" }).click();
  await expect(note).toBeFocused();
  await page.keyboard.type(" again");
  await page.keyboard.press("Escape");
  await expect(note).toBeHidden();
  await expect(
    list.getByRole("button", { name: "Look this up" }),
  ).toBeFocused();
  await list.getByRole("listitem").getByRole("button").first().click();
  await expect(progress(page)).toHaveText(marked);
  expect(later).not.toBe(marked);
});

test("a note that cannot be saved stays with its reason", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Emma", copy: {} });
  const added = await addFile(page, book.id, epub);
  await page.goto(`/read/${added.files[0]?.id}`);
  await page.getByRole("button", { name: "Just looking" }).click();
  const mark = page.getByRole("button", { name: "Bookmark this page" });
  const marked = page.getByRole("button", { name: "Remove bookmark" });
  await mark.click();
  await expect(marked).toBeVisible();
  await expect(async () => {
    await page.getByRole("button", { name: "Next page" }).click();
    await expect(mark).toBeVisible({ timeout: 1000 });
  }).toPass();
  await mark.click();
  await expect(marked).toBeVisible();
  await page.goto("/library");
  await page.getByRole("link", { name: /Emma/ }).first().click();
  const list = page.getByRole("region", { name: "Highlights and bookmarks" });
  await page.route("**/api/v1/marks/*", (route) =>
    route.request().method() === "PUT"
      ? route.fulfill({ status: 500, json: { error: { code: "internal" } } })
      : route.fallback(),
  );
  await list.getByRole("button", { name: "Add a note" }).first().click();
  const note = list.getByLabel("Your note");
  await page.keyboard.type("Keep me");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(list.getByRole("alert")).toBeVisible();
  await expect(note).toHaveValue("Keep me");
  // Typed on after the refusal, and the card goes without the field being left.
  await page.keyboard.type(" too");
  await page.goBack();
  await expect(list).toBeHidden();
  await page.goForward();
  await expect(note).toHaveValue("Keep me too");
  await note.focus();

  await page.unroute("**/api/v1/marks/*");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(note).toBeHidden();
  await page.reload();
  const kept = list.getByRole("button", { name: "Keep me too" });
  await expect(kept).toBeVisible();

  // Removing asks nothing and can be undone; the focus goes to the next row.
  const rows = list.getByRole("listitem");
  const more = rows.first().getByRole("button", { name: "More" });
  await expect(more).toHaveAccessibleDescription(/\S/);
  await more.press("Enter");
  await page.getByRole("menuitem", { name: "Remove" }).press("Enter");
  await expect(rows).toHaveCount(1);
  await expect(rows.getByRole("button").first()).toBeFocused();
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(kept).toBeVisible();
});

test("a note field that was not touched writes nothing", async ({ page }) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Emma", copy: {} });
  const added = await addFile(page, book.id, epub);
  await page.goto(`/read/${added.files[0]?.id}`);
  await page.getByRole("button", { name: "Just looking" }).click();
  await page.getByRole("button", { name: "Bookmark this page" }).click();
  await expect(
    page.getByRole("button", { name: "Remove bookmark" }),
  ).toBeVisible();
  await page.goto(`/books/${book.id}`);
  const list = page.getByRole("region", { name: "Highlights and bookmarks" });
  const open = list.getByRole("button", { name: "Add a note" });
  await open.click();
  await expect(list.getByLabel("Your note")).toBeFocused();

  // Written elsewhere meanwhile, and fetched here.
  const url = `/api/v1/books/${book.id}/marks`;
  const answer = await page.request.get(url);
  const [mark] = ((await answer.json()) as { items: Record<string, unknown>[] })
    .items;
  if (!mark) throw new Error("no bookmark");
  const { id, bookId, format, locator, time, duration } = mark;
  await page.request.put(`/api/v1/marks/${id}`, {
    data: { bookId, format, locator, time, duration, note: "From elsewhere" },
  });
  const fetched = page.waitForResponse((response) =>
    response.url().includes(url),
  );
  await page.evaluate(() =>
    window.dispatchEvent(new Event("visibilitychange")),
  );
  await fetched;

  await page.getByRole("heading", { name: "Highlights and bookmarks" }).click();
  await list.getByRole("button", { name: "From elsewhere" }).click();

  // The press on a button below lands, although closing the field moves it.
  const download = page.waitForEvent("download");
  await list.getByRole("button", { name: /Export as text/ }).click();
  await download;
});

/** Selects words of the shown chapter, as a drag across them would. */
const select = (page: Page, words: string) =>
  page.evaluate((words) => {
    const view = document.querySelector("foliate-view") as unknown as {
      renderer: { getContents(): { doc: Document }[] };
    };
    const [content] = view.renderer.getContents();
    const paragraph = content?.doc.querySelector("p")?.firstChild;
    const from = paragraph?.textContent?.indexOf(words) ?? -1;
    if (!content || !paragraph || from < 0) throw new Error("not shown");
    const range = content.doc.createRange();
    range.setStart(paragraph, from);
    range.setEnd(paragraph, from + words.length);
    content.doc.getSelection()?.removeAllRanges();
    content.doc.getSelection()?.addRange(range);
  }, words);

test("highlighting a passage and sharing it with the household", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Emma",
    pageCount: 120,
    copy: {},
  });
  const added = await addFile(page, book.id, epub);
  const member = await createMember(page);
  await page.goto(`/read/${added.files[0]?.id}`);
  await page.getByRole("button", { name: "Just looking" }).click();
  await expect(progress(page)).toHaveText("Page 1 of 120");

  const popover = page.getByRole("dialog", { name: "Highlight" });
  await expect(async () => {
    await select(page, "quick brown fox");
    await expect(popover).toBeVisible({ timeout: 2000 });
  }).toPass();
  await popover.getByRole("button", { name: "Add note" }).click();
  await expect(page.getByLabel("Your note")).toBeFocused();
  await page.keyboard.type("Poor dog");
  // Turning the page leaves the field, which saves it.
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(popover).toBeHidden();
  await expect(progress(page)).not.toHaveText("Page 1 of 120");
  await page.reload();
  // Until the page is back, the buttons turn nothing and no page is named.
  await expect(progress(page)).toHaveText(/^Page (?!1 )\d+ of 120$/);
  await page.getByRole("button", { name: "Previous page" }).click();
  await expect(progress(page)).toHaveText("Page 1 of 120");
  // A highlight is no bookmark of its page.
  await expect(
    page.getByRole("button", { name: "Bookmark this page" }),
  ).toBeVisible();

  // A colour chosen for words inside the highlight is the highlight's.
  await expect(async () => {
    await select(page, "brown");
    await popover
      .getByRole("button", { name: "Blue" })
      .click({ timeout: 2000 });
  }).toPass();

  await expect(async () => {
    await select(page, "brown");
    await popover
      .getByRole("button", { name: "Add note" })
      .click({ timeout: 2000 });
  }).toPass();
  const typed = page.getByLabel("Your note");
  await expect(typed).toBeFocused();
  await page.keyboard.type(" indeed");
  // The note is saved while the button is still held down.
  const green = popover.getByRole("button", { name: "Green" });
  await green.hover();
  const saved = page.waitForResponse(
    (res) => res.request().method() === "PUT" && res.url().includes("/marks/"),
  );
  await page.mouse.down();
  await saved;
  await expect(typed).not.toHaveAttribute("aria-busy", "true");
  await page.mouse.up();
  await expect(popover.getByRole("button", { name: "Green" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.reload();

  await page.getByRole("button", { name: "Contents" }).click();
  const contents = page.getByRole("dialog", { name: "Contents" });
  await contents.getByRole("button", { name: "Saved" }).click();
  await contents.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Share with household" }).click();
  await expect(
    contents.getByRole("button", { name: "Poor dog indeed" }),
  ).toBeVisible();
  const meta = contents.getByText(/^Green.*Shared with household$/);
  await expect(meta).toBeVisible();
  // Wraps where it does not fit, never cut off.
  expect(
    await meta.evaluate((line) => line.scrollWidth <= line.clientWidth),
  ).toBe(true);

  await page.goto(`/books/${book.id}`);
  const list = page.getByRole("region", { name: "Highlights and bookmarks" });
  await expect(list.getByRole("button", { name: "Poor dog" })).toBeVisible();
  const download = page.waitForEvent("download");
  await list.getByRole("button", { name: /Export as text/ }).click();
  expect((await download).suggestedFilename()).toBe("Emma – highlights.md");

  await list.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Stop sharing" }).click();
  await expect(list.getByText("Shared with household")).toBeHidden();
  await toasts(page).getByRole("button", { name: "Undo" }).click();
  await expect(list.getByText(/Shared with household/)).toBeVisible();

  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await page.getByLabel("Email").fill(member.email);
  await page.getByLabel("Password").fill(member.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/today$/);
  // Without a mark of one's own, what others marked waits for a press.
  await page.goto(`/books/${book.id}`);
  await expect(list.getByRole("button", { name: /shared 1$/ })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(
    list.getByText("Your bookmarks and highlights show up here."),
  ).toBeVisible();
  await expect(page.getByText("Poor dog")).toHaveCount(0);
  // With a mark of one's own, what others marked waits for a press.
  await page.goto(`/read/${added.files[0]?.id}`);
  await page.getByRole("button", { name: "Just looking" }).click();
  await page.getByRole("button", { name: "Bookmark this page" }).click();
  await expect(
    page.getByRole("button", { name: "Remove bookmark" }),
  ).toBeVisible();
  await page.goto(`/books/${book.id}`);
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByText("Poor dog")).toHaveCount(0);
  const face = list.getByRole("button", { name: /shared 1$/ });
  await expect(face).toHaveAttribute("aria-pressed", "false");
  await face.click();
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(list.getByText("Poor dog")).toBeVisible();
});

test("removing a highlight from over the page keeps the focus", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, { title: "Emma", copy: {} });
  const added = await addFile(page, book.id, epub);
  await page.goto(`/read/${added.files[0]?.id}`);
  await page.getByRole("button", { name: "Just looking" }).click();
  await expect(progress(page)).toBeVisible();
  const popover = page.getByRole("dialog", { name: "Highlight" });
  await expect(async () => {
    await select(page, "quick brown fox");
    await popover
      .getByRole("button", { name: "Add note" })
      .click({ timeout: 2000 });
  }).toPass();
  await expect(page.getByLabel("Your note")).toBeFocused();
  await popover
    .getByRole("button", { name: "Remove highlight" })
    .press("Enter");
  await expect(popover).toBeHidden();
  await expect(page.getByRole("button", { name: "Contents" })).toBeFocused();
});

test("bookmarking a moment of an audiobook and jumping to it", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const title = "Two Files";
  const book = await importAudiobook(page, audiobookDir, title, [
    "01 one.mp3",
    "02 two.mp3",
  ]);
  await page.goto(`/books/${book.id}`);
  await page.getByRole("button", { name: "Listen", exact: true }).click();
  await page.getByRole("button", { name: "Just looking" }).click();
  const bar = page.getByRole("region", { name: "Audiobook player" });
  await expect(bar).toBeVisible();
  const controls = await openPlayer(page, title);

  await controls.getByRole("button", { name: "Bookmark this moment" }).click();
  await expect(
    controls.getByRole("button", { name: /^Saved at/ }),
  ).toBeVisible();
  await expect(controls.getByTestId("bookmark-tick")).toHaveCount(1);

  await controls.getByRole("button", { name: "Chapters" }).click();
  const list = page.getByRole("dialog", { name: "Chapters" });
  await list.getByRole("button", { name: "Bookmarks" }).click();
  await list.getByRole("button", { name: /^0:00:/ }).click();
  await controls
    .getByRole("button", { name: "Back to where you were" })
    .click();
  await expect(
    controls.getByRole("button", { name: "Back to where you were" }),
  ).toBeHidden();
});

test("a bookmark whose audiobook does not load says so", async ({
  page,
  audiobookDir,
}) => {
  await setupAdmin(page);
  const book = await importAudiobook(page, audiobookDir, "Two Files", [
    "01 one.mp3",
    "02 two.mp3",
  ]);
  const [audio] = book.files;
  const tracks = await page.request.get(`/api/v1/files/${audio?.id}/tracks`);
  const { duration } = (await tracks.json()) as { duration: number };
  const made = await page.request.put(`/api/v1/marks/${crypto.randomUUID()}`, {
    data: {
      bookId: book.id,
      format: "audio",
      locator: JSON.stringify({ title: "1", time: 1000 }),
      time: 1000,
      duration,
    },
  });
  expect(await made.text()).toContain(book.id);
  await page.route("**/api/v1/files/*/tracks", (route) => route.abort());
  await page.goto(`/books/${book.id}`);
  await page
    .getByRole("region", { name: "Highlights and bookmarks" })
    .getByRole("button", { name: /0:00:01/ })
    .click();
  // A lost connection is tried again a few times first.
  await expect(toasts(page).getByRole("listitem")).toHaveCount(1, {
    timeout: 15_000,
  });
});
