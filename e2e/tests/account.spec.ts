import { networkInterfaces } from "node:os";
import {
  admin,
  createMember,
  expect,
  openAccountMenu,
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
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Account" }).click();
  await expect(page.getByRole("heading", { name: "Account" })).toBeVisible();

  const name = page.getByRole("region", { name: "Name" });
  await name.getByLabel("Name").fill("Mara K.");
  await name.getByRole("button", { name: "Save" }).click();
  await expect(name.getByRole("status")).toHaveText("Your name was changed.");
  await expect(
    page.getByRole("button", { name: "Account: Mara K." }),
  ).toBeVisible();

  const password = page.getByRole("region", { name: "Password" });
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
  await expect(page.getByRole("heading", { name: "Account" })).toBeVisible();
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

  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Account" }).click();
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
  // Signing in leads straight to the account page: a page.goto right after
  // signing in can be cut short by the app's own move to the library.
  await page.goto(`${url.origin}/login?redirect=/account`);
  await page.getByLabel("Email").fill(admin.email);
  await page.getByLabel("Password").fill(admin.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/account$/);

  const phone = page.getByRole("region", { name: "Phone app" });
  await expect(phone.getByRole("img", { name: /QR code/ })).toBeVisible();
  await expect(phone).not.toContainText("only works on this computer");
});

test("creating and revoking an OPDS app password", async ({
  page,
  context,
  baseURL,
}, testInfo) => {
  await setupAdmin(page);
  await page.goto("/account");

  const opds = page.getByRole("region", { name: "E-readers (OPDS)" });
  const origin = new URL(baseURL ?? "").origin;
  await expect(
    opds.getByRole("textbox", { name: "OPDS catalogue address:" }),
  ).toHaveValue(`${origin}/opds`);
  await expect(opds).toContainText("No app passwords yet.");

  await opds.getByLabel("Device or app name").fill("KOReader");
  await opds.getByRole("button", { name: "Create app password" }).click();

  const secretBox = opds.getByRole("textbox", { name: "New app password" });
  await expect(secretBox).toBeVisible();
  const secret = await secretBox.inputValue();
  expect(secret.length).toBeGreaterThanOrEqual(24);
  await expect(opds).toContainText("It will not be shown again.");
  await expect(opds.getByRole("listitem")).toHaveCount(1);
  await expect(opds.getByRole("listitem").first()).toContainText("KOReader");
  await expect(opds.getByRole("listitem").first()).toContainText("Never used");

  if (testInfo.project.name === "desktop") {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], {
      origin,
    });
    await opds.getByRole("button", { name: "Copy password" }).click();
    await expect(toasts(page)).toContainText("App password copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      secret,
    );
  }

  // Reloading hides the one-time secret while keeping the app password listed.
  await page.reload();
  await expect(
    opds.getByRole("textbox", { name: "New app password" }),
  ).toHaveCount(0);
  await expect(opds.getByRole("listitem")).toHaveCount(1);

  await opds.getByRole("button", { name: "Revoke" }).click();
  await expect(toasts(page)).toContainText("App password revoked");
  await expect(opds).toContainText("No app passwords yet.");
});

test("a long address wraps whole in the phone app and OPDS fields", async ({
  page,
}) => {
  await setupAdmin(page);
  await page.goto("/account");

  const longAddress = `https://books.example.com/${"shelf/".repeat(12)}opds`;
  const addresses = [
    page.getByRole("textbox", { name: "In the app, enter this address:" }),
    page.getByRole("textbox", { name: "OPDS catalogue address:" }),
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
