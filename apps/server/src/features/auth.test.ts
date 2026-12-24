import { describe, expect, it, vi } from "vitest";
import { createAuth, handleAuthRequest } from "../auth.ts";
import { session } from "../db/schema.ts";
import { createTestApp } from "../test/app.ts";

describe("auth", () => {
  it("has no public sign-up", async () => {
    const { request } = createTestApp();
    const res = await request("/api/auth/sign-up/email", {
      method: "POST",
      body: { name: "Eve", email: "eve@example.com", password: "password123" },
    });
    expect(res.ok).toBe(false);
    expect(
      (await (await request("/api/v1/instance")).json()).setupRequired,
    ).toBe(true);
  });

  it("signs in with email and password and accepts the bearer token", async () => {
    const { request, setupAdmin, signIn } = createTestApp();
    await setupAdmin("admin@example.com");
    expect(
      (await signIn("admin@example.com", "wrong-password")).res.status,
    ).toBe(401);

    const { res, token } = await signIn("admin@example.com", "password123");
    expect(res.status).toBe(200);
    expect(
      (await request("/api/v1/users", { token: token ?? "" })).status,
    ).toBe(200);
  });

  it("warns about a failed sign-in, but not about a missing BASE_URL", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { signIn } = createTestApp();
    await signIn("nobody@example.com", "password123");
    expect(warn.mock.calls).toEqual([["[Better Auth]", "User not found"]]);
    warn.mockRestore();
  });

  it("keeps a session for 90 days", async () => {
    const { db, setupAdmin, signIn } = createTestApp();
    await setupAdmin("admin@example.com");
    db.delete(session).run();
    const signedInAt = Date.now();
    expect((await signIn("admin@example.com", "password123")).res.status).toBe(
      200,
    );
    const expiresAt = db.select().from(session).get()?.expiresAt.getTime();
    const day = 24 * 60 * 60 * 1000;
    expect(((expiresAt ?? 0) - signedInAt) / day).toBeCloseTo(90, 2);
  });

  it("rejects /api/v1 requests without a session", async () => {
    const { request } = createTestApp();
    const res = await request("/api/v1/users");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      error: { code: "unauthorized", message: "Not signed in" },
    });
  });

  it("answers unknown API paths with the error shape", async () => {
    const { request, setupAdmin } = createTestApp();
    const token = await setupAdmin();
    const res = await request("/api/v1/nope", { token });
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: { code: "not_found" } });
  });

  it("lets users change their own name", async () => {
    const { request, setupAdmin } = createTestApp();
    const token = await setupAdmin();
    const res = await request("/api/v1/account", {
      method: "PATCH",
      token,
      body: { name: "Mara K." },
    });
    expect(res.status).toBe(200);
    const current = await (await request("/api/v1/session", { token })).json();
    expect(current.user.name).toBe("Mara K.");
  });

  it("changes the own password only with the current one and ends other sessions", async () => {
    const { request, setupAdmin, signIn } = createTestApp();
    const token = await setupAdmin("admin@example.com");
    const other = (await signIn("admin@example.com", "password123")).token;
    const change = (currentPassword: string) =>
      request("/api/v1/account/password", {
        method: "PUT",
        token,
        body: {
          currentPassword,
          newPassword: "another-password",
          token: true,
        },
      });

    expect((await change("wrong-password")).status).toBe(400);
    expect(
      (await request("/api/v1/users", { token: other ?? "" })).status,
    ).toBe(200);

    const res = await change("password123");
    expect(res.status).toBe(200);
    expect(
      (await request("/api/v1/users", { token: other ?? "" })).status,
    ).toBe(401);
    const { token: kept } = await res.json();
    expect((await request("/api/v1/users", { token: kept })).status).toBe(200);
    expect((await signIn("admin@example.com", "password123")).res.status).toBe(
      401,
    );
    expect(
      (await signIn("admin@example.com", "another-password")).res.status,
    ).toBe(200);
  });

  describe("client address", () => {
    async function signInAddress({
      baseUrl,
      trustProxy = 0,
      headers = {},
      connectionAddress,
    }: {
      baseUrl?: string;
      trustProxy?: number;
      headers?: Record<string, string>;
      connectionAddress?: string;
    }) {
      const { db, config, setupAdmin } = createTestApp();
      await setupAdmin("admin@example.com");
      const auth = createAuth(db, {
        ...config,
        authSecret: "a-test-secret-that-is-long-enough",
        baseUrl,
        trustProxy,
      });
      db.delete(session).run();
      const incoming = new Request("http://localhost/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify({
          email: "admin@example.com",
          password: "password123",
        }),
      });
      const res = await handleAuthRequest(
        auth,
        incoming,
        connectionAddress,
        trustProxy,
      );
      expect(res.status).toBe(200);
      return {
        ipAddress: db.select().from(session).get()?.ipAddress,
        incoming,
      };
    }

    it("ignores x-forwarded-for when TRUST_PROXY is off, even if BASE_URL is set", async () => {
      const { ipAddress } = await signInAddress({
        baseUrl: "http://localhost",
        trustProxy: 0,
        headers: { "x-forwarded-for": "203.0.113.9" },
        connectionAddress: "192.0.2.7",
      });
      expect(ipAddress).toBe("192.0.2.7");
    });

    it("extracts the rightmost x-forwarded-for hop when TRUST_PROXY=1", async () => {
      expect(
        (
          await signInAddress({
            trustProxy: 1,
            headers: { "x-forwarded-for": "198.51.100.1, 203.0.113.9" },
            connectionAddress: "10.0.0.2",
          })
        ).ipAddress,
      ).toBe("203.0.113.9");
      expect(
        (
          await signInAddress({
            trustProxy: 1,
            headers: {},
            connectionAddress: "10.0.0.2",
          })
        ).ipAddress,
      ).toBe("10.0.0.2");
    });

    it("extracts the Nth hop from the right when TRUST_PROXY=2 and falls back when fewer hops exist", async () => {
      expect(
        (
          await signInAddress({
            trustProxy: 2,
            headers: {
              "x-forwarded-for": "192.0.2.1, 198.51.100.1, 203.0.113.9",
            },
            connectionAddress: "10.0.0.2",
          })
        ).ipAddress,
      ).toBe("198.51.100.1");
      expect(
        (
          await signInAddress({
            trustProxy: 2,
            headers: { "x-forwarded-for": "203.0.113.9" },
            connectionAddress: "10.0.0.2",
          })
        ).ipAddress,
      ).toBe("10.0.0.2");
    });

    it("cannot be spoofed via x-hootshelf-client-address", async () => {
      const { ipAddress } = await signInAddress({
        trustProxy: 0,
        headers: { "x-hootshelf-client-address": "203.0.113.9" },
        connectionAddress: "192.0.2.7",
      });
      expect(ipAddress).toBe("192.0.2.7");
    });

    it("does not mutate the incoming request's headers", async () => {
      const { incoming } = await signInAddress({
        trustProxy: 1,
        headers: { "x-forwarded-for": "203.0.113.9" },
        connectionAddress: "10.0.0.2",
      });
      expect(incoming.headers.get("x-hootshelf-client-address")).toBeNull();
    });

    it("passes TRUSTED_ORIGINS through to Better Auth", async () => {
      const { db, config } = createTestApp({
        BASE_URL: "https://books.example.net",
        TRUSTED_ORIGINS: "http://192.168.1.10:3000, https://alt.example.net/",
      });
      const auth = createAuth(db, config);
      expect(auth.options.trustedOrigins).toEqual([
        "http://192.168.1.10:3000",
        "https://alt.example.net",
      ]);
    });
  });
});
