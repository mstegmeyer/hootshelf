import type { Page } from "@playwright/test";
import { createBook } from "../catalogue.ts";
import { expect, setupAdmin, test } from "../fixtures.ts";
import { addProgress, setStatus, today } from "../reading.ts";

/** Opens the genre "Fantasy" in the settings. */
async function openFantasy(page: Page) {
  await setupAdmin(page);
  await page.goto("/settings/genres");
  await page
    .getByRole("list", { name: "Genres" })
    .getByRole("button", { name: /^Fantasy/ })
    .click();
}

/** Holds back the answers to changes sent to `url` and counts them. */
async function holdChanges(page: Page, url: string) {
  const sent: string[] = [];
  const release = Promise.withResolvers<void>();
  await page.route(url, async (route) => {
    const method = route.request().method();
    if (method !== "GET") {
      sent.push(method);
      await release.promise;
    }
    await route.continue();
  });
  return { sent, release: release.resolve };
}

test("a saving button keeps focus and width and sends once", async ({
  page,
}) => {
  await openFantasy(page);
  let requests = 0;
  const answer = Promise.withResolvers<void>();
  await page.route("**/api/v1/genres/*", async (route) => {
    requests += 1;
    await answer.promise;
    await route.continue();
  });
  const name = page.getByLabel("Name");
  await name.fill("Fantastic");
  const save = page.getByRole("button", { name: "Save" });
  const width = (await save.boundingBox())?.width;

  // Safari does not focus a button that is clicked, so the keyboard presses it.
  await save.press("Enter");
  await expect(save).toHaveAttribute("aria-busy", "true");
  await expect(save).toHaveAttribute("aria-disabled", "true");
  await expect(save).toBeFocused();
  // The ring has taken the place of the word.
  await expect(save).toHaveCSS("-webkit-text-fill-color", "rgba(0, 0, 0, 0)");
  expect((await save.boundingBox())?.width).toBe(width);
  await page.keyboard.press("Enter");
  await name.press("Enter");
  await save.focus();

  answer.resolve();
  await expect(save).not.toHaveAttribute("aria-busy");
  await expect(save).toBeFocused();
  await expect(page.getByRole("region", { name: "Fantastic" })).toBeVisible();
  expect(requests).toBe(1);
});

test("a refused save says why and can be tried again", async ({ page }) => {
  await openFantasy(page);
  const panel = page.getByRole("region", { name: "Fantasy" });
  const save = panel.getByRole("button", { name: "Save" });
  await panel.getByLabel("Name").fill("Crime");
  await save.press("Enter");
  await expect(panel.getByRole("alert")).toHaveText(
    "There is already a genre with this name.",
  );
  await expect(save).toBeFocused();
  await expect(save).not.toHaveAttribute("aria-busy");
  await expect(save).not.toHaveAttribute("aria-disabled");

  await panel.getByLabel("Name").fill("Fantastic");
  await save.press("Enter");
  await expect(page.getByRole("region", { name: "Fantastic" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a press at the very edge of a button counts", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/settings/genres");
  const add = page.getByRole("button", { name: "Add genre" });
  const box = await add.boundingBox();
  if (!box) throw new Error("the button is not on the page");
  await page.mouse.move(box.x + 1, box.y + box.height / 2);
  await page.mouse.down();
  // The pressed button has become smaller by now.
  await page.waitForTimeout(500);
  await page.mouse.up();
  await expect(page.getByRole("dialog", { name: "Add a genre" })).toBeVisible();
});

test("of several buttons only the pressed one works, and none sends again", async ({
  page,
}) => {
  await setupAdmin(page);
  for (const name of ["KOReader", "Moon+ Reader"]) {
    const res = await page.request.post("/api/v1/account/app-passwords", {
      data: { name },
    });
    expect(res.status()).toBe(201);
  }
  await page.goto("/settings/apps");
  const revoke = (name: string) =>
    page
      .getByRole("listitem")
      .filter({ hasText: name })
      .getByRole("button", { name: "Revoke" });
  const { sent, release } = await holdChanges(page, "**/app-passwords/*");

  await revoke("KOReader").press("Enter");
  await expect(revoke("KOReader")).toHaveAttribute("aria-busy", "true");
  await expect(revoke("KOReader")).toBeFocused();
  await expect(revoke("Moon+ Reader")).toHaveAttribute("aria-disabled", "true");
  await expect(revoke("Moon+ Reader")).not.toHaveAttribute("aria-busy");
  await revoke("Moon+ Reader").press("Enter");
  await expect(revoke("Moon+ Reader")).toBeFocused();
  await revoke("KOReader").click({ force: true });

  release();
  await expect(revoke("KOReader")).toHaveCount(0);
  await expect(revoke("Moon+ Reader")).toBeEnabled();
  expect(sent).toEqual(["DELETE"]);
});

test("Enter in a field waits for the form's other button too", async ({
  page,
}) => {
  await setupAdmin(page);
  const book = await createBook(page, {
    title: "Middlemarch",
    pageCount: 800,
    copy: {},
  });
  await setStatus(page.request, book.id, "reading");
  await addProgress(page.request, book.id, today(), 100);
  await page.goto(`/books/${book.id}`);
  await page.getByRole("button", { name: "Update progress" }).click();
  const dialog = page.getByRole("dialog", { name: "Update progress" });
  const { sent, release } = await holdChanges(page, "**/reading/books/*/*");

  const finished = dialog.getByRole("button", { name: "I finished the book" });
  await finished.press("Enter");
  await expect(finished).toHaveAttribute("aria-busy", "true");
  const save = dialog.getByRole("button", { name: "Save" });
  await expect(save).not.toHaveAttribute("aria-busy");
  await dialog.getByLabel("I am on page").press("Enter");

  release();
  await expect(dialog).toBeHidden();
  expect(sent).toEqual(["POST"]);
});

test("adding a book shows which of the two buttons was pressed", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/library?add=true");
  const dialog = page.getByRole("dialog", { name: "Add a book" });
  await dialog.getByRole("tab", { name: "Enter by hand" }).click();
  await dialog.getByLabel("Title", { exact: true }).fill("Middlemarch");
  const add = dialog.getByRole("button", { name: "Add", exact: true });
  const addNext = dialog.getByRole("button", { name: "Add and enter next" });
  const { sent, release } = await holdChanges(page, "**/api/v1/books");

  await addNext.press("Enter");
  await expect(addNext).toHaveAttribute("aria-busy", "true");
  await expect(addNext).toBeFocused();
  await expect(add).toHaveAttribute("aria-disabled", "true");
  await expect(add).not.toHaveAttribute("aria-busy");
  // Would add the book again and close the dialog.
  await dialog.getByLabel("Title", { exact: true }).press("Enter");

  release();
  await expect(dialog.getByRole("status")).toHaveText(
    "“Middlemarch” was added.",
  );
  expect(sent).toEqual(["POST"]);
});
