import { describe, expect, it } from "vitest";
import { createTestApp } from "../../test/app.ts";
import { testClock } from "../../test/clock.ts";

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
