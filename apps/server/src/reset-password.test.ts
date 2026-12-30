import { execFile } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createDemoAccounts } from "./features/demo/seed.ts";
import { createTestApp } from "./test/app.ts";
import { personalAccess, revoked, working } from "./test/personal-access.ts";

/** Runs the command as its own process beside the open database, as in the container. */
const run = (env: Record<string, string>, ...args: string[]) =>
  new Promise<{ code: number; stdout: string; stderr: string }>((resolve) => {
    execFile(
      process.execPath,
      [join(import.meta.dirname, "reset-password.ts"), ...args],
      { env },
      (error, stdout, stderr) =>
        resolve({ code: Number(error?.code ?? 0), stdout, stderr }),
    );
  });

// Starting a process takes seconds while other tests keep every core busy.
describe("reset-password", { timeout: 30_000 }, () => {
  it("prints the new password", async () => {
    const { paths, setupAdmin, signIn } = createTestApp();
    await setupAdmin("mara@example.com");

    const { code, stdout } = await run(
      { DATA_DIR: paths.dataDir },
      "mara@example.com",
    );

    expect(code).toBe(0);
    expect(stdout).not.toContain("--revoke-keys");
    const password = /\w{4}-\w{4}-\w{4}/.exec(stdout)?.[0] ?? "";
    expect((await signIn("mara@example.com", password)).res.status).toBe(200);
  });

  /** An admin with keys, and a member whose keys no reset may touch. */
  async function household() {
    const app = createTestApp();
    const token = await app.setupAdmin("mara@example.com");
    const ben = {
      name: "Ben",
      email: "ben@example.com",
      password: "password123",
    };
    await app.request("/api/v1/users", { method: "POST", token, body: ben });
    const signedIn = await app.signIn(ben.email, ben.password);
    return {
      env: { DATA_DIR: app.paths.dataDir },
      mara: await personalAccess(app, token, "mara@example.com"),
      ben: await personalAccess(app, signedIn.token ?? "", ben.email),
    };
  }

  it("keeps the keys and says how many still work", async () => {
    const { env, mara } = await household();

    const { code, stdout } = await run(env, "mara@example.com");

    expect(code).toBe(0);
    expect(stdout).toContain(
      "Admin still has 1 app password and 1 API key that work. To revoke them, run the command again with --revoke-keys; it sets another new password.",
    );
    expect(await mara()).toEqual(working);
  });

  it.each([
    ["mara@example.com", "--revoke-keys"],
    ["--revoke-keys", "mara@example.com"],
  ])("revokes the keys for %s %s", async (...args) => {
    const { env, mara, ben } = await household();

    const { code, stdout } = await run(env, ...args);

    expect(code).toBe(0);
    expect(stdout).toContain("Revoked 1 app password and 1 API key.");
    expect(await mara()).toEqual(revoked);
    expect(await ben()).toEqual(working);
  });

  it("fails without an address", async () => {
    expect(await run({})).toEqual({
      code: 1,
      stdout: "",
      stderr: "Usage: reset-password <email> [--revoke-keys]\n",
    });
  });

  it("refuses the demo's own accounts on a demo server", async () => {
    const { paths, auth, signIn } = createTestApp({ DEMO: "on" });
    await createDemoAccounts(auth);

    expect(
      await run({ DATA_DIR: paths.dataDir, DEMO: "on" }, "mara@example.com"),
    ).toEqual({
      code: 1,
      stdout: "",
      stderr: "Demo accounts cannot be changed\n",
    });
    expect((await signIn("mara@example.com", "hootshelf")).res.status).toBe(
      200,
    );
  });
});
