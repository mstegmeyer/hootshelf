import { createHash } from "node:crypto";
import { networkInterfaces } from "node:os";
import {
  admin,
  createMember,
  expect,
  openSettings,
  setupAdmin,
  test,
} from "../fixtures.ts";
import { toasts } from "../toast.ts";

test("changing one's own name and password", async ({
  page,
  browser,
  baseURL,
}) => {
  await setupAdmin(page);
  const otherDevice = await browser.newContext({ baseURL });
  const otherPage = await otherDevice.newPage();
  await otherPage.goto("/login");
  await otherPage.getByLabel("Email").fill(admin.email);
  await otherPage.getByLabel("Password").fill(admin.password);
  await otherPage.getByRole("button", { name: "Sign in" }).click();
  await expect(otherPage).toHaveURL(/\/library$/);

  await page.goto("/library");
  await openSettings(page, "You");
  await expect(
    page.getByRole("heading", { name: "Your account" }),
  ).toBeVisible();

  const name = page.getByLabel("Name", { exact: true });
  await name.fill("Mara K.");
  await name.press("Enter");
  await expect(
    page.getByRole("status").filter({ hasText: "Saved" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Account: Mara K." }),
  ).toBeVisible();

  const password = page.getByRole("region", { name: "Password" });
  await password.getByRole("button", { name: "Change" }).click();
  await password.getByLabel("Current password").fill("wrong-password");
  await password.getByLabel("New password").fill("another-password");
  await password.getByRole("button", { name: "Save" }).click();
  await expect(password.getByRole("alert")).toHaveText(
    "The current password is incorrect.",
  );

  await password.getByLabel("Current password").fill(admin.password);
  await password.getByLabel("New password").fill("another-password");
  await password.getByRole("button", { name: "Save" }).click();
  await expect(password.getByRole("status")).toHaveText(
    "Your password was changed.",
  );

  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Your account" }),
  ).toBeVisible();
  await otherPage.reload();
  await expect(otherPage).toHaveURL(/\/login$/);
  await otherPage.getByLabel("Email").fill(admin.email);
  await otherPage.getByLabel("Password").fill("another-password");
  await otherPage.getByRole("button", { name: "Sign in" }).click();
  await expect(otherPage).toHaveURL(/\/library$/);
  await otherDevice.close();
});

test("a member finds what to enter in the phone app", async ({
  page,
  context,
  baseURL,
}, testInfo) => {
  await setupAdmin(page);
  const member = await createMember(page);
  await context.clearCookies();
  await page.goto("/login");
  await page.getByLabel("Email").fill(member.email);
  await page.getByLabel("Password").fill(member.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/library$/);

  await openSettings(page, "Devices");
  const phone = page.getByRole("region", { name: "Phone app" });
  const origin = new URL(baseURL ?? "").origin;
  await expect(
    phone.getByRole("textbox", { name: "In the app, enter this address:" }),
  ).toHaveValue(origin);
  await expect(phone).toContainText(
    `…and sign in with ${member.email} and your password.`,
  );
  // The e2e server runs on localhost, which a phone cannot reach.
  await expect(phone).toContainText(
    "This address only works on this computer.",
  );
  await expect(phone.getByRole("link")).toHaveCount(0);
  // A QR code of an address only this computer reaches would be no use.
  await expect(phone.getByRole("img", { name: /QR code/ })).toHaveCount(0);

  // Only Chromium lets a test grant clipboard access.
  if (testInfo.project.name !== "desktop") return;
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin,
  });
  await phone.getByRole("button", { name: "Copy" }).click();
  await expect(toasts(page)).toContainText("Address copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    origin,
  );
});

test("the phone app's QR code shows for an address on the network", async ({
  page,
  baseURL,
}) => {
  const lan = Object.values(networkInterfaces())
    .flat()
    .find((net) => net?.family === "IPv4" && !net.internal)?.address;
  test.skip(lan === undefined, "this computer has no network address");
  const url = new URL(baseURL ?? "");
  url.hostname = lan ?? "";

  await setupAdmin(page);
  // Signing in leads straight to the page: a page.goto right after
  // signing in can be cut short by the app's own move to the library.
  await page.goto(`${url.origin}/login?redirect=/settings/devices`);
  await page.getByLabel("Email").fill(admin.email);
  await page.getByLabel("Password").fill(admin.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/settings\/devices$/);

  const phone = page.getByRole("region", { name: "Phone app" });
  await expect(phone.getByRole("img", { name: /QR code/ })).toBeVisible();
  await expect(phone).not.toContainText("only works on this computer");
});

test("creating and revoking an app password", async ({
  page,
  request,
  context,
  baseURL,
}, testInfo) => {
  await setupAdmin(page);
  await page.goto("/settings/devices");

  const card = page.getByRole("region", { name: "E-readers" });
  const origin = new URL(baseURL ?? "").origin;
  await expect(
    card.getByRole("textbox", { name: "OPDS catalogue address" }),
  ).toHaveValue(`${origin}/opds`);
  await expect(
    card.getByRole("textbox", { name: "KOReader sync address" }),
  ).toHaveValue(`${origin}/kosync`);
  await expect(card).toContainText("No app passwords yet.");

  await card.getByLabel("Device or app name").fill("KOReader");
  await card.getByRole("button", { name: "Create" }).click();

  const shown = card.locator("code");
  await expect(shown).toBeVisible();
  const secret = (await shown.textContent()) ?? "";
  expect(secret).toMatch(/^[a-z2-9]{20}$/);
  await expect(card).toContainText("Shown only once.");
  await expect(card.getByRole("listitem").first()).toContainText("KOReader");
  await expect(card.getByRole("listitem").first()).toContainText("Never used");

  if (testInfo.project.name === "desktop") {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], {
      origin,
    });
    await card.getByRole("button", { name: "Copy password" }).click();
    await expect(toasts(page)).toContainText("App password copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      secret,
    );
  }

  // Reloading hides the one-time secret while keeping the app password listed.
  await page.reload();
  await expect(card.getByRole("listitem")).toHaveCount(1);
  await expect(card.locator("code")).toHaveCount(0);

  const basic = Buffer.from(`${admin.email}:${secret}`).toString("base64");
  const catalogue = async () => {
    const res = await request.get("/opds", {
      headers: { authorization: `Basic ${basic}` },
    });
    return res.status();
  };
  expect(await catalogue()).toBe(200);
  const revoke = card.getByRole("button", { name: "Revoke" });
  const question = page.getByRole("dialog", { name: "Revoke “KOReader”?" });
  await revoke.click();
  await expect(question).toContainText("It stops working at once.");
  await expect(question.getByRole("button", { name: "Cancel" })).toBeFocused();
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(question).toBeHidden();
  await expect(revoke).toBeFocused();
  expect(await catalogue()).toBe(200);

  await revoke.click();
  await question.getByRole("button", { name: "Revoke" }).click();
  await expect(question).toBeHidden();
  expect(await catalogue()).toBe(401);
  await expect(toasts(page)).toContainText("App password revoked");
  await expect(card).toContainText("No app passwords yet.");

  // One that was just made does not stay to be copied once it is revoked.
  await card.getByLabel("Device or app name").fill("KOReader");
  await card.getByRole("button", { name: "Create" }).click();
  await expect(shown).toBeVisible();
  await revoke.click();
  await question.getByRole("button", { name: "Revoke" }).click();
  await expect(card).toContainText("No app passwords yet.");
  await expect(shown).toHaveCount(0);
});

test("a key that cannot be revoked says so in the window", async ({ page }) => {
  await setupAdmin(page);
  const names = ["Kindle", "Kobo"];
  for (const name of names) {
    const res = await page.request.post("/api/v1/account/app-passwords", {
      data: { name },
    });
    expect(res.status()).toBe(201);
  }
  await page.goto("/settings/devices");
  const items = page
    .getByRole("region", { name: "E-readers" })
    .getByRole("listitem");
  const answer = Promise.withResolvers<void>();
  await page.route("**/app-passwords/*", async (route) => {
    await answer.promise;
    await route.abort();
  });
  await items
    .filter({ hasText: "Kindle" })
    .getByRole("button", { name: "Revoke" })
    .click();
  const question = page.getByRole("dialog", { name: "Revoke “Kindle”?" });
  const revoke = question.getByRole("button", { name: "Revoke" });
  await revoke.click();
  await expect(revoke).toHaveAttribute("aria-busy", "true");
  // Closed now, the window could not say how it went.
  await question.getByRole("button", { name: "Close" }).click();
  await expect(question).toBeVisible();
  answer.resolve();
  await expect(question.getByRole("alert")).toHaveText(
    "The server cannot be reached.",
  );
  await expect(revoke).not.toHaveAttribute("aria-busy");

  // Revoked elsewhere in the meantime, which is what was wished.
  await page.unroute("**/app-passwords/*");
  await page.route("**/app-passwords/*", (route) =>
    route.fulfill({
      status: 404,
      json: { error: { code: "not_found", message: "gone" } },
    }),
  );
  await revoke.click();
  await expect(question).toBeHidden();
  await expect(toasts(page)).toContainText("App password revoked");
  // The row it was asked from is about to go.
  await expect(
    items.filter({ hasText: "Kobo" }).getByRole("button", { name: "Revoke" }),
  ).toBeFocused();
});

test("creating and revoking an API key", async ({
  page,
  request,
  context,
  baseURL,
}, testInfo) => {
  await setupAdmin(page);
  await page.goto("/settings/devices");

  const card = page.getByRole("region", { name: "Assistants and scripts" });
  await expect(card).toContainText("No API keys yet.");
  const access = card.getByRole("group", { name: "Access" });
  await expect(
    access.getByRole("radio", { name: "Read and write" }),
  ).toBeChecked();

  const origin = new URL(baseURL ?? "").origin;
  await expect(card.getByRole("textbox", { name: "MCP address" })).toHaveValue(
    `${origin}/mcp`,
  );
  const command = card.getByRole("textbox", {
    name: "Command for Claude Code",
  });
  const commandWith = (key: string) =>
    `claude mcp add --transport http hootshelf ${origin}/mcp --header "Authorization: Bearer ${key}"`;
  await expect(command).toHaveValue(commandWith("<your key>"));

  const shown = card.locator("code");
  const create = async () => {
    await card.getByLabel("Name").fill("Claude");
    await card.getByRole("button", { name: "Create" }).click();
    await expect(card.getByLabel("Name")).toHaveValue("");
    await expect(shown).toBeVisible();
    return (await shown.textContent()) ?? "";
  };

  const secret = await create();
  expect(secret).toMatch(/^hoot_[a-z2-9]{32}$/);
  await expect(command).toHaveValue(commandWith(secret));
  await expect(card.getByRole("status")).toContainText("Shown only once.");
  const items = card.getByRole("listitem");
  await expect(items).toContainText("Read and write");
  await expect(items).toContainText("Never used");

  if (testInfo.project.name === "desktop") {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], {
      origin,
    });
    await card.getByRole("button", { name: "Copy key" }).click();
    await expect(toasts(page)).toContainText("API key copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      secret,
    );
  }

  await page.reload();
  await expect(items).toHaveCount(1);
  await expect(shown).toHaveCount(0);
  await expect(command).toHaveValue(commandWith("<your key>"));

  // A second key of the same name: revoking the other one leaves it shown.
  await access.getByRole("radio", { name: "Read only" }).check();
  const second = await create();
  await expect(items).toHaveCount(2);
  const works = async (key: string) => {
    const res = await request.get("/api/v1/genres", {
      headers: { authorization: `Bearer ${key}` },
    });
    return res.status();
  };
  const question = page.getByRole("dialog", { name: "Revoke “Claude”?" });
  const ask = (access: string) =>
    items
      .filter({ hasText: access })
      .getByRole("button", { name: "Revoke" })
      .click();
  const revoke = async (access: string) => {
    await ask(access);
    await question.getByRole("button", { name: "Revoke" }).click();
    await expect(question).toBeHidden();
  };

  await ask("Read and write");
  await expect(question).toContainText("It stops working at once.");
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(question).toBeHidden();
  expect(await works(secret)).toBe(200);

  await revoke("Read and write");
  expect(await works(secret)).toBe(401);
  expect(await works(second)).toBe(200);
  await expect(toasts(page)).toContainText("API key revoked");
  await expect(items).toHaveCount(1);
  await expect(items).toContainText("Read only");
  await expect(shown).toHaveText(second);
  await expect(command).toHaveValue(commandWith(second));

  await revoke("Read only");
  await expect(card).toContainText("No API keys yet.");
  await expect(shown).toHaveCount(0);
  await expect(command).toHaveValue(commandWith("<your key>"));
});

test("setting up KOReader", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/settings/devices");
  const card = page.getByRole("region", { name: "E-readers" });
  const toggle = card.locator("button[aria-expanded]");
  const firstStep = card.getByText("Open a book downloaded from Hootshelf");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(firstStep).toBeHidden();

  await toggle.click();
  await expect(firstStep).toBeVisible();
  await expect(card).toContainText("First create an app password.");
  await toggle.click();
  await expect(firstStep).toBeHidden();

  await card.getByLabel("Device or app name").fill("Kobo");
  await card.getByRole("button", { name: "Create" }).click();
  await expect(card.locator("code")).toBeVisible();
  await card.getByRole("button", { name: "Set up KOReader" }).first().click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(card.locator("#koreader-setup")).toBeFocused();
  await expect(card).not.toContainText("First create");

  // A book the server does not have, as KOReader sends it.
  const secret = (await card.locator("code").textContent()) ?? "";
  const pushed = await page.request.put("/kosync/syncs/progress", {
    headers: {
      "x-auth-user": admin.email,
      "x-auth-key": createHash("md5").update(secret).digest("hex"),
    },
    data: {
      document: "0".repeat(32),
      progress: "1",
      percentage: 0.5,
      device: "Kobo",
      device_id: "A1",
    },
  });
  expect(pushed.status()).toBe(200);
  await page.reload();
  await expect(card.getByRole("listitem")).toContainText(
    "sent an unknown book",
  );
  await expect(firstStep).toBeHidden();
});

test("a long address wraps whole in the phone app and OPDS fields", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/devices");

  const longAddress = `https://books.example.com/${"shelf/".repeat(12)}opds`;
  const addresses = [
    page.getByRole("textbox", { name: "In the app, enter this address:" }),
    page.getByRole("textbox", { name: "OPDS catalogue address" }),
    page.getByRole("textbox", { name: "KOReader sync address" }),
  ];
  for (const address of addresses) {
    await address.evaluate((element, value) => {
      (element as HTMLTextAreaElement).value = value;
    }, longAddress);
    await expect(address).toHaveValue(longAddress);

    const size = await address.evaluate((element) => ({
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
    }));
    expect(size.scrollWidth).toBeLessThanOrEqual(size.clientWidth);
    expect(size.scrollHeight).toBeLessThanOrEqual(size.clientHeight);
    // A single line is 40 px tall, so the box must have grown to hold the wrap.
    expect(size.clientHeight).toBeGreaterThan(40);
  }
});
