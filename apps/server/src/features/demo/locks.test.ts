import { describe, expect, it } from "vitest";
import { createTestApp } from "../../test/app.ts";
import { isDemoAccount } from "./accounts.ts";
import { createDemoAccounts } from "./seed.ts";

async function demoApp(env: Record<string, string> = { DEMO: "on" }) {
  const t = createTestApp(env);
  const ids = await createDemoAccounts(t.auth);
  const mara = (await t.signIn("mara@example.com", "hootshelf")).token ?? "";
  const ben = (await t.signIn("ben@example.com", "hootshelf")).token ?? "";
  return { ...t, ids, mara, ben };
}

const errorCode = async (res: Response) =>
  ((await res.json()) as { error: { code: string } }).error.code;

describe("demo locks", () => {
  it("knows the demo addresses in any case", () => {
    expect(isDemoAccount("Ben@Example.com")).toBe(true);
    expect(isDemoAccount("ben@example.org")).toBe(false);
  });

  it("refuses to reset a demo account's password", async () => {
    const t = await demoApp();
    const res = await t.request(`/api/v1/users/${t.ids.ben}/password`, {
      method: "PUT",
      token: t.mara,
      body: { password: "another-one-1" },
    });
    expect(res.status).toBe(403);
    expect(await errorCode(res)).toBe("demo_locked");
    expect((await t.signIn("ben@example.com", "hootshelf")).res.status).toBe(
      200,
    );
  });

  it("refuses to change a demo account's role", async () => {
    const t = await demoApp();
    const res = await t.request(`/api/v1/users/${t.ids.ben}/role`, {
      method: "PUT",
      token: t.mara,
      body: { role: "admin" },
    });
    expect(res.status).toBe(403);
    expect(await errorCode(res)).toBe("demo_locked");
  });

  it("refuses to remove a demo account", async () => {
    const t = await demoApp();
    const res = await t.request(`/api/v1/users/${t.ids.theo}`, {
      method: "DELETE",
      token: t.mara,
    });
    expect(res.status).toBe(403);
    expect(await errorCode(res)).toBe("demo_locked");
  });

  it("still manages accounts that visitors add", async () => {
    const t = await demoApp();
    const created = await t.request("/api/v1/users", {
      method: "POST",
      token: t.mara,
      body: {
        name: "Visitor",
        email: "visitor@example.org",
        password: "visitor-pass-1",
      },
    });
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };
    const reset = await t.request(`/api/v1/users/${id}/password`, {
      method: "PUT",
      token: t.mara,
      body: { password: "visitor-pass-2" },
    });
    expect(reset.status).toBe(204);
    const role = await t.request(`/api/v1/users/${id}/role`, {
      method: "PUT",
      token: t.mara,
      body: { role: "admin" },
    });
    expect(role.status).toBe(200);
    const removed = await t.request(`/api/v1/users/${id}`, {
      method: "DELETE",
      token: t.mara,
    });
    expect(removed.status).toBe(204);
  });

  it("refuses to rename a demo account", async () => {
    const t = await demoApp();
    const res = await t.request("/api/v1/account", {
      method: "PATCH",
      token: t.ben,
      body: { name: "Someone Else" },
    });
    expect(res.status).toBe(403);
    expect(await errorCode(res)).toBe("demo_locked");
    const session = await t.request("/api/v1/session", { token: t.ben });
    expect(await session.json()).toMatchObject({ user: { name: "Ben" } });
  });

  it("lets accounts that visitors add rename themselves", async () => {
    const t = await demoApp();
    await t.request("/api/v1/users", {
      method: "POST",
      token: t.mara,
      body: {
        name: "Visitor",
        email: "visitor@example.org",
        password: "visitor-pass-1",
      },
    });
    const visitor =
      (await t.signIn("visitor@example.org", "visitor-pass-1")).token ?? "";
    const res = await t.request("/api/v1/account", {
      method: "PATCH",
      token: visitor,
      body: { name: "Guest" },
    });
    expect(res.status).toBe(200);
  });

  it("refuses password change for a demo account", async () => {
    const t = await demoApp();
    const res = await t.request("/api/v1/account/password", {
      method: "PUT",
      token: t.ben,
      body: { currentPassword: "hootshelf", newPassword: "another-one-1" },
    });
    expect(res.status).toBe(403);
    expect(await errorCode(res)).toBe("demo_locked");
    expect((await t.signIn("ben@example.com", "hootshelf")).res.status).toBe(
      200,
    );
  });

  it("does not expose Better Auth session revocation routes", async () => {
    const t = await demoApp();
    const first = (await t.signIn("ben@example.com", "hootshelf")).token ?? "";
    const second = (await t.signIn("ben@example.com", "hootshelf")).token ?? "";
    for (const path of [
      "revoke-session",
      "revoke-sessions",
      "revoke-other-sessions",
    ]) {
      const res = await t.request(`/api/auth/${path}`, {
        method: "POST",
        token: first,
        body: { token: second },
      });
      expect(res.status).toBe(404);
    }
    const session = await t.request("/api/v1/session", { token: second });
    const body = (await session.json()) as { user: { email: string } };
    expect(body.user.email).toBe("ben@example.com");
  });

  it("keeps the languages of the accounts and of new users", async () => {
    const t = await demoApp();
    for (const path of ["/account/language", "/users/default-language"]) {
      const res = await t.request(`/api/v1${path}`, {
        method: "PUT",
        token: t.mara,
        body: { language: "de" },
      });
      expect(res.status).toBe(403);
      expect(await errorCode(res)).toBe("demo_locked");
    }
  });

  it("lets a visitor's own account change its password", async () => {
    const t = await demoApp();
    const created = await t.request("/api/v1/users", {
      method: "POST",
      token: t.mara,
      body: {
        name: "Visitor",
        email: "visitor@example.org",
        password: "visitor-pass-1",
      },
    });
    expect(created.status).toBe(201);
    const { token } = await t.signIn("visitor@example.org", "visitor-pass-1");
    const res = await t.request("/api/v1/account/password", {
      method: "PUT",
      token: token ?? "",
      body: {
        currentPassword: "visitor-pass-1",
        newPassword: "visitor-pass-2",
      },
    });
    expect(res.status).toBe(200);
    expect(
      (await t.signIn("visitor@example.org", "visitor-pass-2")).res.status,
    ).toBe(200);
  });

  it("locks nothing without DEMO", async () => {
    const t = createTestApp();
    await createDemoAccounts(t.auth);
    const { token } = await t.signIn("ben@example.com", "hootshelf");
    const res = await t.request("/api/v1/account/password", {
      method: "PUT",
      token: token ?? "",
      body: { currentPassword: "hootshelf", newPassword: "another-one-1" },
    });
    expect(res.status).toBe(200);
  });
});
