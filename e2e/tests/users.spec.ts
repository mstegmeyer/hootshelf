import type { Page } from "@playwright/test";
import {
  createMember,
  expect,
  openAccountMenu,
  openSettings,
  setupAdmin,
  test,
} from "../fixtures.ts";
import { toasts } from "../toast.ts";

const row = (page: Page, email: string) =>
  page.getByRole("listitem").filter({ hasText: email });

type Copied = { copied?: string };

/** Replaces the clipboard with one that keeps what is copied, or refuses. */
async function stubClipboard(page: Page, works = true) {
  await page.addInitScript((works) => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => {
          if (!works) throw new Error("Not allowed");
          (window as Copied).copied = text;
        },
      },
    });
  }, works);
}

const copied = (page: Page) => page.evaluate(() => (window as Copied).copied);

test("the admin adds a member who can sign in but not manage users", async ({
  page,
}) => {
  await stubClipboard(page);
  await setupAdmin(page);
  await page.goto("/library");
  await openSettings(page, "Household");
  await expect(
    page.getByRole("heading", { name: "Who can sign in" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Add someone" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a user" });
  await expect(dialog.getByLabel("Name")).toBeFocused();
  await dialog.getByLabel("Name").fill("Ben");
  await dialog.getByLabel("Email").fill("ben@example.com");
  const password = dialog.getByLabel("Password", { exact: true });
  await expect(password).toHaveValue("");
  await dialog.getByRole("button", { name: "Generate" }).click();
  await expect(password).toHaveValue(/^[^-]{4}-[^-]{4}-[^-]{4}$/);
  // A generated password is shown at once.
  await expect(password).toHaveAttribute("type", "text");
  const show = dialog.getByRole("button", { name: "Show password" });
  await expect(show).toHaveAttribute("aria-pressed", "true");
  await show.click();
  await expect(show).toHaveAttribute("aria-pressed", "false");
  await expect(password).toHaveAttribute("type", "password");
  await show.click();
  await expect(password).toHaveAttribute("type", "text");
  const generated = await password.inputValue();
  await dialog.getByRole("button", { name: "Add user" }).click();

  const details = page.getByRole("dialog", {
    name: "Sign-in details for Ben",
  });
  await expect(details.getByRole("definition")).toHaveText([
    new URL(page.url()).origin,
    "ben@example.com",
    generated,
  ]);
  await details.getByRole("button", { name: "Copy" }).click();
  await expect(toasts(page)).toContainText("Sign-in details copied");
  expect(await copied(page)).toBe(
    `Your Hootshelf account: ${new URL(page.url()).origin} · ben@example.com · password ${generated}. You can change the password in the settings.`,
  );
  await details.getByRole("button", { name: "Done" }).click();
  await expect(details).toBeHidden();
  await expect(page.getByText("ben@example.com")).toBeVisible();

  await page.getByRole("button", { name: "Add someone" }).click();
  await expect(dialog.getByLabel("Password", { exact: true })).toHaveValue("");
  // Not with Escape: pressed the moment a dialog appears, it still goes to what lies below.
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();

  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await page.getByLabel("Email").fill("ben@example.com");
  await page.getByLabel("Password").fill(generated);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/library$/);

  await page.goto("/settings/users");
  await expect(page).toHaveURL(/\/settings\/you$/);
  await expect(
    page.getByRole("heading", { name: "Who can sign in" }),
  ).toHaveCount(0);
});

test("resetting a member's password signs the member out", async ({
  page,
  browser,
  baseURL,
}) => {
  await stubClipboard(page, false);
  await setupAdmin(page);
  const member = await createMember(page);
  const memberContext = await browser.newContext({ baseURL });
  const memberPage = await memberContext.newPage();
  await memberPage.goto("/login");
  await memberPage.getByLabel("Email").fill(member.email);
  await memberPage.getByLabel("Password").fill(member.password);
  await memberPage.getByRole("button", { name: "Sign in" }).click();
  await expect(memberPage).toHaveURL(/\/library$/);
  const created = await memberContext.request.post(
    "/api/v1/account/app-passwords",
    { headers: { origin: baseURL ?? "" }, data: { name: "Reader" } },
  );
  const { secret } = await created.json();
  const basic = Buffer.from(`${member.email}:${secret}`).toString("base64");
  const catalogue = () =>
    memberContext.request.get("/opds", {
      headers: { authorization: `Basic ${basic}` },
    });
  expect((await catalogue()).status()).toBe(200);

  await page.goto("/settings/users");
  await row(page, member.email)
    .getByRole("button", { name: "Reset password" })
    .click();
  const dialog = page.getByRole("dialog", { name: "New password for Ben" });
  await expect(dialog).toContainText("Ben will be signed out on all devices.");
  const password = dialog.getByLabel("New password", { exact: true });
  await expect(password).toBeFocused();
  await dialog.getByRole("button", { name: "Generate" }).click();
  await expect(password).toHaveAttribute("type", "text");
  const generated = await password.inputValue();
  const revoke = dialog.getByRole("switch", {
    name: "Also revoke app passwords and API keys",
  });
  await expect(revoke).not.toBeChecked();
  await revoke.click();
  await dialog.getByRole("button", { name: "Save" }).click();

  const details = page.getByRole("dialog", {
    name: "Sign-in details for Ben",
  });
  await expect(details.getByRole("status")).toHaveText(
    "The password for Ben was changed.",
  );
  await expect(details.getByRole("definition")).toHaveText([
    new URL(page.url()).origin,
    member.email,
    generated,
  ]);
  await expect(details.getByRole("button", { name: "Copy" })).toBeFocused();
  // Without a clipboard (plain http), the text shows, selected to copy.
  await details.getByRole("button", { name: "Copy" }).click();
  await expect(toasts(page)).toContainText("could not be copied");
  const text = details.getByLabel("Text to send");
  await expect(text).toBeFocused();
  await expect(text).toHaveValue(
    `Your Hootshelf account: ${new URL(page.url()).origin} · ${member.email} · password ${generated}. You can change the password in the settings.`,
  );
  // The toast stays clear of the dialog's buttons, also on a phone's sheet.
  const done = details.getByRole("button", { name: "Done" });
  const toastBox = await toasts(page).getByRole("listitem").boundingBox();
  const doneBox = await done.boundingBox();
  expect(toastBox).not.toBeNull();
  expect(doneBox).not.toBeNull();
  if (toastBox && doneBox) {
    const apart =
      toastBox.y + toastBox.height <= doneBox.y ||
      doneBox.y + doneBox.height <= toastBox.y;
    expect(apart).toBe(true);
  }
  await done.click();
  await expect(details).toBeHidden();

  expect((await catalogue()).status()).toBe(401);
  await memberPage.reload();
  await expect(memberPage).toHaveURL(/\/login$/);
  await memberPage.getByLabel("Email").fill(member.email);
  await memberPage.getByLabel("Password").fill(generated);
  await memberPage.getByRole("button", { name: "Sign in" }).click();
  await expect(memberPage).toHaveURL(/\/library$/);
  await memberContext.close();
});

test("a generated password is shown and can be copied before saving", async ({
  page,
}) => {
  await stubClipboard(page);
  await setupAdmin(page);
  const member = await createMember(page);
  await page.goto("/settings/users");
  await row(page, member.email)
    .getByRole("button", { name: "Reset password" })
    .click();
  const dialog = page.getByRole("dialog", { name: "New password for Ben" });
  const password = dialog.getByLabel("New password", { exact: true });
  await expect(password).toHaveValue("");
  const copy = dialog.getByRole("button", { name: "Copy password" });
  await expect(copy).toBeDisabled();

  await dialog.getByRole("button", { name: "Generate" }).click();
  await expect(password).toHaveValue(/^[^-]{4}-[^-]{4}-[^-]{4}$/);
  await expect(password).toHaveAttribute("type", "text");
  await expect(
    dialog.getByRole("button", { name: "Show password" }),
  ).toHaveAttribute("aria-pressed", "true");
  const generated = await password.inputValue();

  await expect(copy).toBeEnabled();
  await copy.click();
  await expect(toasts(page)).toContainText("Password copied");
  expect(await copied(page)).toBe(generated);
});

test("the admin makes a member an admin and takes the role away again", async ({
  page,
}) => {
  await setupAdmin(page);
  const member = await createMember(page);
  await page.goto("/settings/users");
  const ben = row(page, member.email);
  await expect(ben).toContainText("Member");

  await ben.getByRole("button", { name: "More for Ben" }).click();
  await page.getByRole("menuitem", { name: "Make admin" }).click();
  let dialog = page.getByRole("dialog", { name: "Make Ben an admin?" });
  await dialog.getByRole("button", { name: "Make admin" }).click();
  await expect(dialog).toBeHidden();
  await expect(ben).toContainText("Admin");

  await ben.getByRole("button", { name: "More for Ben" }).click();
  await page.getByRole("menuitem", { name: "Remove admin role" }).click();
  dialog = page.getByRole("dialog", {
    name: "Remove the admin role from Ben?",
  });
  await dialog.getByRole("button", { name: "Remove admin role" }).click();
  await expect(dialog).toBeHidden();
  await expect(ben).toContainText("Member");
});

test("the admin removes a member after confirming", async ({ page }) => {
  await setupAdmin(page);
  const member = await createMember(page);
  await page.goto("/settings/users");
  await expect(row(page, "mara@example.com").getByRole("button")).toHaveCount(
    0,
  );

  await row(page, member.email)
    .getByRole("button", { name: "More for Ben" })
    .click();
  await page.getByRole("menuitem", { name: "Remove" }).click();
  const dialog = page.getByRole("dialog", { name: "Remove Ben?" });
  await expect(dialog).toContainText(
    "their reading history will be deleted. The books and copies they added stay in the library.",
  );
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(member.email)).toBeVisible();

  await row(page, member.email)
    .getByRole("button", { name: "More for Ben" })
    .click();
  await page.getByRole("menuitem", { name: "Remove" }).click();
  await dialog.getByRole("button", { name: "Remove user" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(member.email)).toHaveCount(0);

  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await page.getByLabel("Email").fill(member.email);
  await page.getByLabel("Password").fill(member.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "The email or password is incorrect.",
  );
});
