import { describe, expect, it, vi } from "vitest";
import { session } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import {
  personalAccess,
  revoked,
  working,
} from "../../test/personal-access.ts";

const hashing = vi.hoisted(() => ({ running: 0, mostAtOnce: 0 }));

vi.mock("better-auth/crypto", async (original) => {
  const crypto = await original<typeof import("better-auth/crypto")>();
  const counted =
    <Args extends unknown[], Result>(
      work: (...args: Args) => Promise<Result>,
    ) =>
    async (...args: Args) => {
      hashing.running += 1;
      hashing.mostAtOnce = Math.max(hashing.mostAtOnce, hashing.running);
      try {
        return await work(...args);
      } finally {
        hashing.running -= 1;
      }
    };
  return {
    ...crypto,
    hashPassword: counted(crypto.hashPassword),
    verifyPassword: counted(crypto.verifyPassword),
  };
});

describe("session and account", () => {
  it("signs in with a cookie for web clients and does not expose a bearer token", async () => {
    const { request, setupAdmin } = createTestApp();
    await setupAdmin("admin@example.com");

    const res = await request("/api/v1/session", {
      method: "POST",
      body: { email: "admin@example.com", password: "password123" },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      user: { email: string; role: string };
      token?: string;
    };
    expect(body.user).toMatchObject({
      email: "admin@example.com",
      role: "admin",
    });
    expect(body.token).toBeUndefined();

    const cookie = res.headers.get("set-cookie")?.split(";")[0] ?? "";
    expect(cookie).toContain("session_token");

    const current = await request("/api/v1/session", { headers: { cookie } });
    expect(current.status).toBe(200);
    expect(await current.json()).toMatchObject({
      user: { email: "admin@example.com", role: "admin" },
    });
  });

  it("signs in with a bearer token when token: true is passed", async () => {
    const { request, setupAdmin } = createTestApp();
    await setupAdmin("admin@example.com");

    const res = await request("/api/v1/session", {
      method: "POST",
      body: {
        email: "admin@example.com",
        password: "password123",
        token: true,
      },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toBeNull();
    const body = (await res.json()) as {
      user: { email: string };
      token?: string;
    };
    expect(body.token).toBeTruthy();

    const current = await request("/api/v1/session", { token: body.token });
    expect(current.status).toBe(200);
    expect(await current.json()).toMatchObject({
      user: { email: "admin@example.com" },
    });
  });

  it("answers 401 invalid_credentials for wrong email or password", async () => {
    const { request, setupAdmin } = createTestApp();
    await setupAdmin("admin@example.com");

    const res = await request("/api/v1/session", {
      method: "POST",
      body: { email: "admin@example.com", password: "wrong-password" },
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({
      error: { code: "invalid_credentials" },
    });
  });

  it("hashes one password at a time when sign-ins arrive together", async () => {
    const { setupAdmin, signIn } = createTestApp();
    await setupAdmin("admin@example.com");
    hashing.mostAtOnce = 0;

    const answers = await Promise.all([
      signIn("admin@example.com", "password123"),
      signIn("admin@example.com", "wrong-password"),
      signIn("admin@example.com", "password123"),
    ]);

    expect(answers.map(({ res }) => res.status)).toEqual([200, 401, 200]);
    expect(hashing.mostAtOnce).toBe(1);
  });

  it("answers 401 on GET /api/v1/session when not signed in", async () => {
    const { request } = createTestApp();
    const res = await request("/api/v1/session");
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({
      error: { code: "unauthorized" },
    });
  });

  it("signs out on DELETE /api/v1/session", async () => {
    const { request, setupAdmin } = createTestApp();
    const token = await setupAdmin("admin@example.com");

    const out = await request("/api/v1/session", { method: "DELETE", token });
    expect(out.status).toBe(204);

    const after = await request("/api/v1/session", { token });
    expect(after.status).toBe(401);
  });

  it("updates the signed-in user's name", async () => {
    const { request, setupAdmin } = createTestApp();
    const token = await setupAdmin("admin@example.com");

    const res = await request("/api/v1/account", {
      method: "PATCH",
      token,
      body: { name: "Mara K." },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ user: { name: "Mara K." } });

    const current = await request("/api/v1/session", { token });
    expect(await current.json()).toMatchObject({ user: { name: "Mara K." } });
  });

  it("keeps the user's language, or none for the browser's", async () => {
    const { request, setupAdmin, signIn } = createTestApp();
    const token = await setupAdmin("admin@example.com");
    const other =
      (await signIn("admin@example.com", "password123")).token ?? "";
    const put = (language: unknown) =>
      request("/api/v1/account/language", {
        method: "PUT",
        token,
        body: { language },
      });
    const current = async () =>
      (
        (await (await request("/api/v1/session", { token: other })).json()) as {
          user: { language: string | null };
        }
      ).user.language;
    expect(await current()).toBeNull();

    const res = await put("de");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ user: { language: "de" } });
    expect(await current()).toBe("de");

    expect((await put("tlh")).status).toBe(400);
    expect(await current()).toBe("de");

    expect((await put(null)).status).toBe(200);
    expect(await current()).toBeNull();
  });

  it("tells the language when signing in", async () => {
    const { request, setupAdmin } = createTestApp();
    const token = await setupAdmin("admin@example.com");
    await request("/api/v1/account/language", {
      method: "PUT",
      token,
      body: { language: "nl" },
    });
    const res = await request("/api/v1/session", {
      method: "POST",
      body: { email: "admin@example.com", password: "password123" },
    });
    expect(await res.json()).toMatchObject({ user: { language: "nl" } });
  });

  it.each([
    { name: "keeps the keys", body: {}, status: 200, expected: working },
    {
      name: "revokes the keys on request",
      body: { revokeKeys: true },
      status: 200,
      expected: revoked,
    },
    {
      name: "revokes nothing when the current password is wrong",
      body: { revokeKeys: true, currentPassword: "wrong-password" },
      status: 400,
      expected: working,
    },
  ])("$name on an own password change", async (row) => {
    const app = createTestApp();
    const admin = await app.setupAdmin();
    const ben = {
      name: "Ben",
      email: "ben@example.com",
      password: "password123",
    };
    await app.request("/api/v1/users", {
      method: "POST",
      token: admin,
      body: ben,
    });
    const { token } = await app.signIn(ben.email, ben.password);
    const mine = await personalAccess(app, admin, "admin@example.com");
    const theirs = await personalAccess(app, token ?? "", ben.email);

    const res = await app.request("/api/v1/account/password", {
      method: "PUT",
      token: admin,
      body: {
        currentPassword: "password123",
        newPassword: "another-password",
        ...row.body,
      },
    });

    expect(res.status).toBe(row.status);
    expect(await mine()).toEqual(row.expected);
    expect(await theirs()).toEqual(working);
  });

  it("changes the password, rejects wrong or short ones, and revokes other sessions", async () => {
    const { request, setupAdmin, signIn } = createTestApp();
    const token = await setupAdmin("admin@example.com");
    const other = (await signIn("admin@example.com", "password123")).token;

    const wrong = await request("/api/v1/account/password", {
      method: "PUT",
      token,
      body: {
        currentPassword: "wrong-password",
        newPassword: "another-password",
        token: true,
      },
    });
    expect(wrong.status).toBe(400);
    expect(await wrong.json()).toMatchObject({
      error: { code: "wrong_password" },
    });

    const tooShort = await request("/api/v1/account/password", {
      method: "PUT",
      token,
      body: {
        currentPassword: "password123",
        newPassword: "short",
        token: true,
      },
    });
    expect(tooShort.status).toBe(400);
    expect(await tooShort.json()).toMatchObject({
      error: { code: "password_too_short" },
    });

    const res = await request("/api/v1/account/password", {
      method: "PUT",
      token,
      body: {
        currentPassword: "password123",
        newPassword: "another-password",
        token: true,
      },
    });
    expect(res.status).toBe(200);
    const { token: fresh } = (await res.json()) as { token?: string };
    expect(fresh).toBeTruthy();

    expect(
      (await request("/api/v1/session", { token: other ?? "" })).status,
    ).toBe(401);
    expect((await request("/api/v1/session", { token: fresh })).status).toBe(
      200,
    );
    expect((await signIn("admin@example.com", "password123")).res.status).toBe(
      401,
    );
    expect(
      (await signIn("admin@example.com", "another-password")).res.status,
    ).toBe(200);
  });

  it("answers 404 for every /api/auth/* path", async () => {
    const { request, setupAdmin } = createTestApp();
    const token = await setupAdmin("admin@example.com");

    for (const [method, path] of [
      ["GET", "/api/auth/get-session"],
      ["POST", "/api/auth/sign-in/email"],
      ["POST", "/api/auth/sign-up/email"],
      ["POST", "/api/auth/sign-out"],
      ["POST", "/api/auth/update-user"],
      ["POST", "/api/auth/change-password"],
    ] as const) {
      const res = await request(path, {
        method,
        token,
        body: method === "GET" ? undefined : {},
      });
      expect(res.status, `${method} ${path}`).toBe(404);
      expect(await res.json()).toMatchObject({ error: { code: "not_found" } });
    }
  });

  it("ignores x-forwarded-for when TRUST_PROXY is off even if BASE_URL is set", async () => {
    const { db, setupAdmin, request } = createTestApp({
      BASE_URL: "http://localhost",
    });
    await setupAdmin("admin@example.com");
    db.delete(session).run();

    const res = await request("/api/v1/session", {
      method: "POST",
      headers: { "x-forwarded-for": "198.51.100.1, 203.0.113.9" },
      body: { email: "admin@example.com", password: "password123" },
    });
    expect(res.status).toBe(200);
    expect(db.select().from(session).get()?.ipAddress).toBe("127.0.0.1");
  });

  it("extracts the configured hop from x-forwarded-for when TRUST_PROXY is set", async () => {
    const oneHop = createTestApp({ TRUST_PROXY: "1" });
    await oneHop.setupAdmin("admin@example.com");
    oneHop.db.delete(session).run();

    const res1 = await oneHop.request("/api/v1/session", {
      method: "POST",
      headers: { "x-forwarded-for": "198.51.100.1, 203.0.113.9" },
      body: { email: "admin@example.com", password: "password123" },
    });
    expect(res1.status).toBe(200);
    expect(oneHop.db.select().from(session).get()?.ipAddress).toBe(
      "203.0.113.9",
    );

    const twoHops = createTestApp({ TRUST_PROXY: "2" });
    await twoHops.setupAdmin("admin@example.com");
    twoHops.db.delete(session).run();

    const res2 = await twoHops.request("/api/v1/session", {
      method: "POST",
      headers: { "x-forwarded-for": "192.0.2.1, 198.51.100.1, 203.0.113.9" },
      body: { email: "admin@example.com", password: "password123" },
    });
    expect(res2.status).toBe(200);
    expect(twoHops.db.select().from(session).get()?.ipAddress).toBe(
      "198.51.100.1",
    );
  });
});
