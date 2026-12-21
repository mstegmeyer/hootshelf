import { describe, expect, it } from "vitest";
import { createTestApp } from "../../test/app.ts";
import { testClock } from "../../test/clock.ts";
import { basicAuthRateLimit, createBasicAuthRateLimiter } from "./service.ts";

const basicHeader = (email: string, secret: string) =>
  `Basic ${Buffer.from(`${email}:${secret}`).toString("base64")}`;

describe("app passwords", () => {
  it("creates, lists, and revokes app passwords for the signed-in user only", async () => {
    const clock = testClock(1_700_000_000_000);
    const { request, setupAdmin, signIn } = createTestApp({}, { clock });
    const adminToken = await setupAdmin("admin@example.com");

    const memberRes = await request("/api/v1/users", {
      method: "POST",
      token: adminToken,
      body: {
        name: "Member",
        email: "member@example.com",
        password: "password123",
        role: "member",
      },
    });
    expect(memberRes.status).toBe(201);
    const memberToken =
      (await signIn("member@example.com", "password123")).token ?? "";

    const empty = await request("/api/v1/account/app-passwords", {
      token: adminToken,
    });
    expect(empty.status).toBe(200);
    expect(await empty.json()).toEqual({ items: [] });

    const createdRes = await request("/api/v1/account/app-passwords", {
      method: "POST",
      token: adminToken,
      body: { name: "KOReader" },
    });
    expect(createdRes.status).toBe(201);
    const created = (await createdRes.json()) as {
      appPassword: {
        id: string;
        name: string;
        createdAt: number;
        lastUsedAt: number | null;
      };
      secret: string;
    };
    expect(created.appPassword).toMatchObject({
      name: "KOReader",
      createdAt: 1_700_000_000_000,
      lastUsedAt: null,
    });
    expect(created.secret.length).toBeGreaterThanOrEqual(24);

    // Listing does not return the secret or hash, and isolates per user.
    const adminList = await request("/api/v1/account/app-passwords", {
      token: adminToken,
    });
    const adminBody = (await adminList.json()) as {
      items: Record<string, unknown>[];
    };
    expect(adminBody.items).toEqual([created.appPassword]);
    expect(adminBody.items[0]).not.toHaveProperty("hash");
    expect(adminBody.items[0]).not.toHaveProperty("secret");

    const memberList = await request("/api/v1/account/app-passwords", {
      token: memberToken,
    });
    expect(await memberList.json()).toEqual({ items: [] });

    // Another user cannot revoke admin's app password.
    const forbiddenRevoke = await request(
      `/api/v1/account/app-passwords/${created.appPassword.id}`,
      { method: "DELETE", token: memberToken },
    );
    expect(forbiddenRevoke.status).toBe(404);

    // Admin revokes their own app password.
    const revoke = await request(
      `/api/v1/account/app-passwords/${created.appPassword.id}`,
      { method: "DELETE", token: adminToken },
    );
    expect(revoke.status).toBe(204);

    const after = await request("/api/v1/account/app-passwords", {
      token: adminToken,
    });
    expect(await after.json()).toEqual({ items: [] });
  });

  it("rejects creating or revoking app passwords for demo accounts", async () => {
    const { request, setupAdmin } = createTestApp({ DEMO: "on" });
    const token = await setupAdmin("mara@example.com");

    const res = await request("/api/v1/account/app-passwords", {
      method: "POST",
      token,
      body: { name: "Kobo" },
    });
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({
      error: { code: "demo_locked" },
    });
  });
});

describe("app password sign-in", () => {
  async function setup() {
    const clock = testClock(1_700_000_000_000);
    const app = createTestApp({}, { clock });
    const token = await app.setupAdmin("reader@example.com");
    const res = await app.request("/api/v1/account/app-passwords", {
      method: "POST",
      token,
      body: { name: "KOReader" },
    });
    const { secret } = (await res.json()) as { secret: string };
    const lastUsedAt = async () => {
      const list = await app.request("/api/v1/account/app-passwords", {
        token,
      });
      const body = (await list.json()) as {
        items: { lastUsedAt: number | null }[];
      };
      return body.items[0]?.lastUsedAt;
    };
    return {
      ...app,
      clock,
      auth: basicHeader("reader@example.com", secret),
      lastUsedAt,
    };
  }

  it("does not block another email from the same address after failures", async () => {
    const { request, auth } = await setup();
    const bad = basicHeader("stale@example.com", "wrong-secret");
    for (let i = 0; i < basicAuthRateLimit.maxFailures; i++) {
      const res = await request("/opds", { headers: { authorization: bad } });
      expect(res.status).toBe(401);
    }
    expect(
      (await request("/opds", { headers: { authorization: bad } })).status,
    ).toBe(429);

    const other = await request("/opds", { headers: { authorization: auth } });
    expect(other.status).toBe(200);
  });

  it("still limits an address that tries many emails", async () => {
    const { request, auth } = await setup();
    for (let i = 0; i < basicAuthRateLimit.maxFailuresPerAddress; i++) {
      const res = await request("/opds", {
        headers: { authorization: basicHeader(`x${i}@example.com`, "nope") },
      });
      expect(res.status).toBe(401);
    }
    const res = await request("/opds", { headers: { authorization: auth } });
    expect(res.status).toBe(429);
  });

  it("leaves the limiter empty once the window passes", () => {
    const limiter = createBasicAuthRateLimiter();
    const start = 1_700_000_000_000;
    for (let i = 0; i < 200; i++) {
      limiter.recordFailure(`10.0.${i}.1`, `user${i}@example.com`, start);
    }
    expect(limiter.size()).toBe(400);

    // Another failure after the window prunes everything that expired.
    limiter.recordFailure(
      "192.168.0.1",
      "late@example.com",
      start + basicAuthRateLimit.windowMs + 1,
    );
    expect(limiter.size()).toBe(2);
  });

  it("keeps the limiter within its bound under a flood of addresses", () => {
    const limiter = createBasicAuthRateLimiter(10, 60_000, 50, 100);
    for (let i = 0; i < 500; i++) {
      limiter.recordFailure(`10.0.${i}.1`, "a@example.com", 1_700_000_000_000);
    }
    expect(limiter.size()).toBe(100);
  });

  it("writes lastUsedAt at most once a minute", async () => {
    const { request, auth, clock, lastUsedAt } = await setup();
    const t0 = clock.now();
    expect(await lastUsedAt()).toBeNull();

    expect(
      (await request("/opds", { headers: { authorization: auth } })).status,
    ).toBe(200);
    expect(await lastUsedAt()).toBe(t0);

    clock.advance(30_000);
    await request("/opds", { headers: { authorization: auth } });
    expect(await lastUsedAt()).toBe(t0);

    clock.advance(30_000);
    await request("/opds", { headers: { authorization: auth } });
    expect(await lastUsedAt()).toBe(t0 + 60_000);
  });
});
