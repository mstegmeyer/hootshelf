import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { session } from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import { testClock } from "../../test/clock.ts";

const email = "admin@example.com";
const password = "password123";

async function setup() {
  const clock = testClock(Date.now());
  const app = createTestApp({}, { clock });
  const admin = await app.setupAdmin(email);
  const signInAs = async (
    body: { token?: boolean; email?: string },
    userAgent?: string,
  ) => {
    const res = await app.request("/api/v1/session", {
      method: "POST",
      body: { email, password, ...body },
      headers: userAgent ? { "user-agent": userAgent } : {},
    });
    expect(res.status).toBe(200);
    return res;
  };
  const phones = async (token = admin) => {
    const res = await app.request("/api/v1/account/phones", { token });
    expect(res.status).toBe(200);
    return (await res.json()) as {
      items: { id: string; signedInAt: number; lastSeenAt: number }[];
    };
  };
  return { ...app, clock, admin, signInAs, phones };
}

describe("signed-in phones", () => {
  it("lists a sign-in with a token, whatever the app sent, and none by cookie", async () => {
    const { signInAs, phones } = await setup();
    await signInAs({}, "Mozilla/5.0");
    expect((await phones()).items).toEqual([]);

    const before = Date.now();
    const res = await signInAs({ token: true }, "something-else/1.0");
    const { token } = (await res.json()) as { token: string };
    const body = await phones();
    expect(body.items).toHaveLength(1);
    expect(body.items[0]?.signedInAt).toBeGreaterThanOrEqual(before - 1000);
    expect(body.items[0]?.signedInAt).toBeLessThanOrEqual(Date.now());
    expect(JSON.stringify(body)).not.toContain(token.split(".")[0]);
    expect(Object.keys(body.items[0] ?? {}).sort()).toEqual([
      "id",
      "lastSeenAt",
      "signedInAt",
    ]);
  });

  it("lists the sessions of older apps by their agent, newest first", async () => {
    const { db, signInAs, phones } = await setup();
    const agents = [
      "okhttp/4.12.0",
      "Hootshelf/1 CFNetwork/1568 Darwin/24.0.0",
      "curl/8.0",
    ];
    for (const [index, agent] of agents.entries()) {
      await signInAs({});
      const newest = db.select().from(session).all().at(-1);
      db.update(session)
        .set({ userAgent: agent, createdAt: new Date(1000 * (index + 1)) })
        .where(eq(session.id, newest?.id ?? ""))
        .run();
    }
    expect((await phones()).items.map((item) => item.signedInAt)).toEqual([
      2000, 1000,
    ]);
  });

  it("leaves out expired sessions", async () => {
    const { clock, signInAs, phones, db, admin } = await setup();
    await signInAs({ token: true });
    db.update(session)
      .set({ expiresAt: new Date(clock.now()) })
      .where(eq(session.userAgent, "Hootshelf app"))
      .run();
    expect((await phones(admin)).items).toEqual([]);
  });

  it("shows nobody else's", async () => {
    const { request, admin, signInAs, phones } = await setup();
    const res = await request("/api/v1/users", {
      method: "POST",
      token: admin,
      body: { name: "Ben", email: "ben@example.com", password },
    });
    expect(res.status).toBe(201);
    await signInAs({ token: true, email: "ben@example.com" });
    expect((await phones()).items).toEqual([]);
  });
});
