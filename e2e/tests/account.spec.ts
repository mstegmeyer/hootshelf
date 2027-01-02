import { createHash } from "node:crypto";
import { networkInterfaces } from "node:os";
import type { Page } from "@playwright/test";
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
  await expect(otherPage).toHaveURL(/\/today$/);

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
  await expect(otherPage).toHaveURL(/\/today$/);
  await otherDevice.close();
});

/** Chooses what to connect and returns the part that unfolds. */
async function connect(page: Page, choice: RegExp, region: string) {
  await page.getByRole("button", { name: choice }).click();
  return page.getByRole("region", { name: region });
}

const phoneChoice = /^A phone/;
const readerChoice = /^An e-reader/;
const assistantChoice = /^An assistant or a script/;

const connected = (page: Page) =>
  page.getByRole("region", { name: "Connected" });

/** Takes the phone's first step and returns its region. */
async function scanStep(page: Page) {
  const phone = await connect(page, phoneChoice, "Phone app");
  await phone.getByRole("button", { name: "I have the app" }).click();
  return phone;
}

async function makePassword(page: Page, name?: string) {
  const card = await connect(page, readerChoice, "E-readers");
  if (name) await card.getByLabel("Device or app name").fill(name);
  await card.getByRole("button", { name: "Make a password" }).click();
  await expect(card.locator("code")).toBeVisible();
  return card;
}

const basicAuth = (secret: string) =>
  `Basic ${Buffer.from(`${admin.email}:${secret}`).toString("base64")}`;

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
  await expect(page).toHaveURL(/\/today$/);

  await openSettings(page, "Devices");
  await expect(connected(page)).toContainText("Nothing is connected yet.");
  const phone = await connect(page, phoneChoice, "Phone app");
  await expect(phone.getByRole("heading", { name: "Phone app" })).toBeFocused();
  await expect(phone.getByRole("link")).toHaveCount(0);
  await phone.getByRole("button", { name: "I have the app" }).click();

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
  await expect(phone).toContainText("This page notices by itself.");
});

test("a phone that signs in turns the waiting step into connected", async ({
  page,
  request,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/devices");
  const phone = await scanStep(page);
  await phone.getByRole("button", { name: "I have it" }).click();
  await expect(phone).toContainText("Waiting for the phone");

  const res = await request.post("/api/v1/session", {
    data: { email: admin.email, password: admin.password, token: true },
  });
  expect(res.status()).toBe(200);
  await expect(phone).toContainText("Your phone is connected.");
  await phone.getByRole("button", { name: "Done" }).click();
  await expect(phone).toHaveCount(0);
  await expect(page.getByRole("button", { name: phoneChoice })).toBeFocused();
  await expect(connected(page).getByRole("listitem")).toContainText(
    "Phone app",
  );
  // A phone is signed out on the phone.
  await expect(
    connected(page).getByRole("button", { name: "Revoke" }),
  ).toHaveCount(0);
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

  const phone = await scanStep(page);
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
  const origin = new URL(baseURL ?? "").origin;

  const card = await connect(page, readerChoice, "E-readers");
  await expect(card.getByRole("radio", { name: "KOReader" })).toBeChecked();
  await expect(card.getByLabel("Device or app name")).toHaveValue("KOReader");
  await card.getByRole("radio", { name: "Another with OPDS" }).check();
  await expect(card.getByLabel("Device or app name")).toHaveValue("E-reader");
  await card.getByRole("button", { name: "Make a password" }).click();

  const shown = card.locator("code");
  await expect(shown).toBeVisible();
  const secret = (await shown.textContent()) ?? "";
  expect(secret).toMatch(/^[a-z2-9]{20}$/);
  await expect(card).toContainText("Shown only once.");
  await expect(
    card.getByRole("textbox", { name: "OPDS catalogue address" }),
  ).toHaveValue(`${origin}/opds`);
  await expect(
    card.getByRole("textbox", { name: "KOReader sync address" }),
  ).toHaveCount(0);
  const items = connected(page).getByRole("listitem");
  await expect(items).toContainText("E-reader");
  await expect(items).toContainText("Not used yet");

  if (testInfo.project.name === "desktop") {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], {
      origin,
    });
    await card.getByRole("button", { name: "Copy password" }).click();
    await expect(toasts(page)).toContainText("App password copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      secret,
    );
  } else {
    await card.getByRole("button", { name: "I have it" }).click();
  }
  await expect(card).toContainText("Waiting for the first sync");
  // The password stays until it is typed in.
  await expect(shown).toBeVisible();

  const catalogue = async () => {
    const res = await request.get("/opds", {
      headers: { authorization: basicAuth(secret) },
    });
    return res.status();
  };
  expect(await catalogue()).toBe(200);
  await expect(card).toContainText("Your e-reader is connected.");
  await card.getByRole("button", { name: "Done" }).click();
  await expect(shown).toHaveCount(0);
  await page.reload();
  await expect(items).toHaveCount(1);
  expect(await page.content()).not.toContain(secret);

  const revoke = connected(page).getByRole("button", { name: "Revoke" });
  const question = page.getByRole("dialog", { name: "Revoke “E-reader”?" });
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
  await expect(connected(page)).toContainText("Nothing is connected yet.");

  // One that was just made does not stay to be copied once it is revoked.
  await makePassword(page, "Kobo");
  await connected(page).getByRole("button", { name: "Revoke" }).click();
  await page
    .getByRole("dialog", { name: "Revoke “Kobo”?" })
    .getByRole("button", { name: "Revoke" })
    .click();
  await expect(connected(page)).toContainText("Nothing is connected yet.");
  await expect(page.locator("code")).toHaveCount(0);
});

test("leaving at the second step loses the password and nothing else", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/devices");
  const card = await makePassword(page, "Kindle");
  const secret = (await card.locator("code").textContent()) ?? "";
  await card.getByRole("button", { name: "Later" }).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByRole("button", { name: readerChoice })).toBeFocused();
  const item = connected(page).getByRole("listitem");
  await expect(item).toContainText("Kindle");
  await expect(item).toContainText("Not used yet");
  expect(await page.content()).not.toContain(secret);
  const stored = await page.evaluate(() =>
    JSON.stringify([location.href, { ...localStorage }, { ...sessionStorage }]),
  );
  expect(stored).not.toContain(secret);

  await page.reload();
  await expect(item).toContainText("Not used yet");
  expect(await page.content()).not.toContain(secret);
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
  const items = connected(page).getByRole("listitem");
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
  const origin = new URL(baseURL ?? "").origin;

  const card = await connect(page, assistantChoice, "Assistants and scripts");
  await expect(card.getByRole("radio", { name: "Read only" })).toBeChecked();
  await expect(card.getByLabel("Name")).toHaveValue("Assistant");
  await card.getByRole("radio", { name: "Read and change" }).check();
  await card.getByLabel("Name").fill("Claude");
  await card.getByRole("button", { name: "Make a key" }).click();

  const shown = card.locator("code");
  await expect(shown).toBeVisible();
  const secret = (await shown.textContent()) ?? "";
  expect(secret).toMatch(/^hoot_[a-z2-9]{32}$/);
  await expect(card).toContainText("Shown only once.");
  await expect(card.getByRole("textbox", { name: "MCP address" })).toHaveValue(
    `${origin}/mcp`,
  );
  await expect(
    card.getByRole("textbox", { name: "Command for Claude Code" }),
  ).toHaveValue(
    `claude mcp add --transport http hootshelf ${origin}/mcp --header "Authorization: Bearer ${secret}"`,
  );

  if (testInfo.project.name === "desktop") {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], {
      origin,
    });
    await card.getByRole("button", { name: "Copy key" }).click();
    await expect(toasts(page)).toContainText("API key copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      secret,
    );
  } else {
    await card.getByRole("button", { name: "I have it" }).click();
  }
  await expect(card).toContainText("Waiting for its first question");

  const works = async (key: string) => {
    const res = await request.get("/api/v1/genres", {
      headers: { authorization: `Bearer ${key}` },
    });
    return res.status();
  };
  expect(await works(secret)).toBe(200);
  await expect(card).toContainText("Your assistant is connected.");
  await card.getByRole("button", { name: "Done" }).click();

  const items = connected(page).getByRole("listitem");
  await expect(items).toContainText("Claude");
  await expect(items).toContainText("Read and change");
  await page.reload();
  await expect(items).toHaveCount(1);
  expect(await page.content()).not.toContain(secret);

  const question = page.getByRole("dialog", { name: "Revoke “Claude”?" });
  await items.getByRole("button", { name: "Revoke" }).click();
  await expect(question).toContainText("It stops working at once.");
  await question.getByRole("button", { name: "Revoke" }).click();
  await expect(question).toBeHidden();
  expect(await works(secret)).toBe(401);
  await expect(toasts(page)).toContainText("API key revoked");
  await expect(connected(page)).toContainText("Nothing is connected yet.");
});

test("setting up KOReader", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/settings/devices#koreader-setup");
  const card = page.getByRole("region", { name: "E-readers" });
  await expect(card).toContainText("What is it?");
  const firstStep = card.getByText("Open a book downloaded from Hootshelf");
  await expect(firstStep).toBeHidden();
  await card.getByRole("button", { name: "Make a password" }).click();
  await expect(firstStep).toBeVisible();
  await expect(
    card.getByRole("textbox", { name: "KOReader sync address" }),
  ).toBeVisible();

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
  await expect(connected(page).getByRole("listitem")).toContainText(
    "sent an unknown book",
  );
});

test("a long address wraps whole in the phone app and OPDS fields", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/devices");
  const reader = await makePassword(page);

  const longAddress = `https://books.example.com/${"shelf/".repeat(12)}opds`;
  const fits = async (name: string) => {
    const address = page.getByRole("textbox", { name });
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
  };
  await fits("OPDS catalogue address");
  await fits("KOReader sync address");
  await reader.getByRole("button", { name: "Later" }).click();
  await scanStep(page);
  await fits("In the app, enter this address:");
});

test("the name and kind keep still while a password is made", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/devices");
  const answer = Promise.withResolvers<void>();
  await page.route("**/account/app-passwords", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await answer.promise;
    await route.continue();
  });
  const card = await connect(page, readerChoice, "E-readers");
  const name = card.getByLabel("Device or app name");
  await card.getByRole("button", { name: "Make a password" }).click();
  await expect(name).not.toBeEditable();
  await name.focus();
  await name.press("x");
  await expect(name).toBeFocused();
  await expect(name).toHaveValue("KOReader");
  const other = card.getByRole("radio", { name: "Another with OPDS" });
  await other.click({ force: true });
  await expect(other).not.toBeChecked();
  answer.resolve();
  await expect(card.locator("code")).toBeVisible();
});

test("offline, nothing is made that would be sent later", async ({
  page,
  context,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/devices");
  const card = await connect(page, assistantChoice, "Assistants and scripts");
  await expect(connected(page)).toContainText("Nothing is connected yet.");
  await context.setOffline(true);
  await card.getByRole("button", { name: "Make a key" }).click();
  await expect(card.getByRole("alert")).toHaveText(
    "The server cannot be reached.",
  );
});

test("a key whose answer was lost is listed after all", async ({ page }) => {
  await setupAdmin(page);
  await page.goto("/settings/devices");
  await page.route("**/account/api-keys", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await route.fetch();
    await route.abort();
  });
  const card = await connect(page, assistantChoice, "Assistants and scripts");
  await expect(connected(page)).toContainText("Nothing is connected yet.");
  await card.getByRole("button", { name: "Make a key" }).click();
  await expect(connected(page).getByRole("listitem")).toContainText(
    "Assistant",
  );
});

test("a phone signed in before is not taken for the one waited for", async ({
  page,
  request,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/devices");
  await expect(connected(page)).toContainText("Nothing is connected yet.");
  const res = await request.post("/api/v1/session", {
    data: { email: admin.email, password: admin.password, token: true },
  });
  expect(res.status()).toBe(200);
  let isDown = true;
  let failed = 0;
  await page.route("**/account/phones", (route) => {
    if (!isDown) return route.continue();
    failed += 1;
    return route.abort();
  });
  const phone = await scanStep(page);
  await phone.getByRole("button", { name: "I have it" }).click();
  await expect.poll(() => failed, { timeout: 15_000 }).toBeGreaterThan(4);
  const answered = page.waitForResponse("**/account/phones");
  isDown = false;
  await answered;
  await expect(connected(page).getByRole("listitem")).toHaveCount(1);
  await expect(phone).toContainText("Waiting for the phone");
  await expect(phone).not.toContainText("Your phone is connected.");
});

test("a phone that signs in takes over the focus of the button that goes", async ({
  page,
  request,
}) => {
  await setupAdmin(page);
  await page.goto("/settings/devices");
  const phone = await scanStep(page);
  await phone.getByRole("button", { name: "I have it" }).focus();
  await request.post("/api/v1/session", {
    data: { email: admin.email, password: admin.password, token: true },
  });
  await expect(phone.getByText("Your phone is connected.")).toBeFocused();
});
