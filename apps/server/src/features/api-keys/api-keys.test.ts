import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { user } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { testClock } from "../../test/clock.ts";
import { type ApiKeySummary, verifyApiKey } from "./service.ts";

const path = "/api/v1/account/api-keys";

type Created = { apiKey: ApiKeySummary; secret: string };

async function setup() {
  const clock = testClock(1_700_000_000_000);
  const app = createTestApp({}, { clock });
  const token = await app.setupAdmin("admin@example.com");
  const createKey = async (name = "Agent", access = "write") => {
    const res = await app.request(path, {
      method: "POST",
      token,
      body: { name, access },
    });
    expect(res.status).toBe(201);
    return (await res.json()) as Created;
  };
  const list = async (as = token) => {
    const res = await app.request(path, { token: as });
    expect(res.status).toBe(200);
    return ((await res.json()) as { items: ApiKeySummary[] }).items;
  };
  const addMember = async () => {
    const res = await app.request("/api/v1/users", {
      method: "POST",
      token,
      body: {
        name: "Member",
        email: "member@example.com",
        password: "password123",
        role: "member",
      },
    });
    expect(res.status).toBe(201);
    const { id } = (await res.json()) as { id: string };
    const memberToken =
      (await app.signIn("member@example.com", "password123")).token ?? "";
    return { id, token: memberToken };
  };
  return { ...app, clock, token, createKey, list, addMember };
}

describe("API keys", () => {
  it("creates, lists and revokes keys for the signed-in user only", async () => {
    const { request, token, createKey, list, addMember } = await setup();
    const member = await addMember();
    expect(await list()).toEqual([]);

    const created = await createKey("Agent", "read");
    expect(created.apiKey).toMatchObject({
      name: "Agent",
      access: "read",
      createdAt: 1_700_000_000_000,
      lastUsedAt: null,
    });
    expect(created.secret).toMatch(/^hoot_[a-z2-9]{32}$/);

    const items = await list();
    expect(items).toEqual([created.apiKey]);
    expect(items[0]).not.toHaveProperty("hash");
    expect(items[0]).not.toHaveProperty("secret");

    expect(await list(member.token)).toEqual([]);
    const foreign = await request(`${path}/${created.apiKey.id}`, {
      method: "DELETE",
      token: member.token,
    });
    expect(foreign.status).toBe(404);

    const revoke = await request(`${path}/${created.apiKey.id}`, {
      method: "DELETE",
      token,
    });
    expect(revoke.status).toBe(204);
    expect(await list()).toEqual([]);
  });

  it("lists the newest key first", async () => {
    const { clock, createKey, list } = await setup();
    await createKey("Old");
    clock.advance(1);
    await createKey("New");
    expect((await list()).map((key) => key.name)).toEqual(["New", "Old"]);
  });

  it("does not let demo accounts create or revoke keys", async () => {
    const { request, setupAdmin } = createTestApp({ DEMO: "on" });
    const token = await setupAdmin("mara@example.com");

    const create = await request(path, {
      method: "POST",
      token,
      body: { name: "Agent", access: "read" },
    });
    const revoke = await request(`${path}/any`, { method: "DELETE", token });

    for (const res of [create, revoke]) {
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({
        error: { code: "demo_locked" },
      });
    }
  });

  it("knows a key until it is revoked, and only while its user may sign in", async () => {
    const { db, clock, request, token, createKey, addMember } = await setup();
    const member = await addMember();
    const own = await createKey("Agent", "write");
    const res = await request(path, {
      method: "POST",
      token: member.token,
      body: { name: "Script", access: "read" },
    });
    const theirs = (await res.json()) as Created;
    const verify = (secret: string) => verifyApiKey(db, clock, secret);

    expect(verify(own.secret)).toMatchObject({
      user: { email: "admin@example.com" },
      apiKey: { id: own.apiKey.id, access: "write" },
    });
    expect(verify(`${own.secret}x`)).toBeNull();

    await request(`${path}/${own.apiKey.id}`, { method: "DELETE", token });
    expect(verify(own.secret)).toBeNull();

    expect(verify(theirs.secret)).toMatchObject({ user: { id: member.id } });
    db.update(user).set({ banned: true }).where(eq(user.id, member.id)).run();
    expect(verify(theirs.secret)).toBeNull();

    db.update(user).set({ banned: false }).where(eq(user.id, member.id)).run();
    const removed = await request(`/api/v1/users/${member.id}`, {
      method: "DELETE",
      token,
    });
    expect(removed.status).toBe(204);
    expect(verify(theirs.secret)).toBeNull();
  });

  it("writes lastUsedAt at most once a minute", async () => {
    const { db, clock, createKey, list } = await setup();
    const { secret } = await createKey();
    const t0 = clock.now();
    const useAndRead = async () => {
      verifyApiKey(db, clock, secret);
      return (await list())[0]?.lastUsedAt;
    };

    expect(await useAndRead()).toBe(t0);
    clock.advance(59_999);
    expect(await useAndRead()).toBe(t0);
    clock.advance(1);
    expect(await useAndRead()).toBe(t0 + 60_000);
  });
});
