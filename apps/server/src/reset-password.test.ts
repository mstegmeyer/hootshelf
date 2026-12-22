import { execFile } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createDemoAccounts } from "./features/demo/seed.ts";
import { createTestApp } from "./test/app.ts";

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
    const password = /\w{4}-\w{4}-\w{4}/.exec(stdout)?.[0] ?? "";
    expect((await signIn("mara@example.com", password)).res.status).toBe(200);
  });

  it("fails without an address", async () => {
    expect(await run({})).toEqual({
      code: 1,
      stdout: "",
      stderr: "Usage: reset-password <email>\n",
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
