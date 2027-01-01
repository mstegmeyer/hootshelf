import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  book,
  copy,
  mark,
  reading,
  readingProgress,
  user,
} from "../../db/schema.ts";
import { createTestApp } from "../../test/app.ts";
import {
  personalAccess,
  revoked,
  working,
} from "../../test/personal-access.ts";
import { removeUser, resetPassword } from "./service.ts";

const member = {
  name: "Ben",
  email: "ben@example.com",
  password: "password123",
};

describe("users", () => {
  it("lets the admin create a member who can then sign in", async () => {
    const { request, setupAdmin, signIn } = createTestApp();
    const token = await setupAdmin();

    const res = await request("/api/v1/users", {
      method: "POST",
      token,
      body: member,
    });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({
      name: "Ben",
      email: "ben@example.com",
      role: "member",
    });
    expect((await signIn(member.email, member.password)).res.status).toBe(200);
  });

  it("starts new users in the language an admin set for them", async () => {
    const { request, setupAdmin, signIn } = createTestApp();
    const admin = await setupAdmin();
    const path = "/api/v1/users/default-language";
    const add = async (name: string) => {
      const email = `${name}@example.com`;
      await request("/api/v1/users", {
        method: "POST",
        token: admin,
        body: { ...member, name, email },
      });
      return (await signIn(email, member.password)).token ?? "";
    };
    const languageOf = async (token: string) =>
      (
        (await (await request("/api/v1/session", { token })).json()) as {
          user: { language: string | null };
        }
      ).user.language;
    const set = (token: string, language: string | null) =>
      request(path, { method: "PUT", token, body: { language } });

    expect(await (await request(path, { token: admin })).json()).toEqual({
      language: null,
    });
    const before = await add("before");
    expect((await set(before, "de")).status).toBe(403);

    expect((await set(admin, "de")).status).toBe(204);
    expect(await (await request(path, { token: admin })).json()).toEqual({
      language: "de",
    });
    const during = await add("during");
    expect((await set(admin, null)).status).toBe(204);
    const after = await add("after");

    expect(await Promise.all([before, during, after].map(languageOf))).toEqual([
      null,
      "de",
      null,
    ]);
    expect(await languageOf(admin)).toBeNull();
  });

  it("rejects a duplicate email", async () => {
    const { request, setupAdmin } = createTestApp();
    const token = await setupAdmin();
    await request("/api/v1/users", { method: "POST", token, body: member });
    const res = await request("/api/v1/users", {
      method: "POST",
      token,
      body: member,
    });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: { code: "email_taken" } });
  });

  it("lists users with cursor pagination", async () => {
    const { request, setupAdmin } = createTestApp();
    const token = await setupAdmin();
    for (const name of ["Ben", "Cleo", "Dan"]) {
      await request("/api/v1/users", {
        method: "POST",
        token,
        body: { ...member, name, email: `${name}@example.com` },
      });
    }

    const first = await (
      await request("/api/v1/users?limit=3", { token })
    ).json();
    expect(first.items.map((u: { name: string }) => u.name)).toEqual([
      "Admin",
      "Ben",
      "Cleo",
    ]);
    expect(first.nextCursor).toEqual(expect.any(String));
    expect(first.total).toBe(4);

    const second = await (
      await request(`/api/v1/users?limit=3&cursor=${first.nextCursor}`, {
        token,
      })
    ).json();
    expect(second.items.map((u: { name: string }) => u.name)).toEqual(["Dan"]);
    expect(second.nextCursor).toBeNull();
    expect(second.total).toBe(4);

    const bad = await request("/api/v1/users?cursor=garbage", { token });
    expect(bad.status).toBe(400);
  });

  it("answers password_too_short for a short password", async () => {
    const { request, setupAdmin } = createTestApp();
    const token = await setupAdmin();
    const add = await request("/api/v1/users", {
      method: "POST",
      token,
      body: { ...member, password: "short" },
    });
    expect(add.status).toBe(400);
    expect(await add.json()).toMatchObject({
      error: { code: "password_too_short" },
    });

    const created = await (
      await request("/api/v1/users", { method: "POST", token, body: member })
    ).json();
    const reset = await request(`/api/v1/users/${created.id}/password`, {
      method: "PUT",
      token,
      body: { password: "short" },
    });
    expect(reset.status).toBe(400);
    expect(await reset.json()).toMatchObject({
      error: { code: "password_too_short" },
    });
  });

  it("does not reset the password of whoever asks", async () => {
    const { request, setupAdmin, signIn } = createTestApp();
    const token = await setupAdmin();
    const { items } = await (await request("/api/v1/users", { token })).json();
    const [admin] = items;

    const res = await request(`/api/v1/users/${admin.id}/password`, {
      method: "PUT",
      token,
      body: { password: "new-password" },
    });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: { code: "own_account" } });
    expect((await signIn(admin.email, "new-password")).res.status).toBe(401);
  });

  it("resets a password and ends the user's sessions", async () => {
    const { request, setupAdmin, signIn } = createTestApp();
    const token = await setupAdmin();
    const { id } = await (
      await request("/api/v1/users", { method: "POST", token, body: member })
    ).json();
    const memberToken =
      (await signIn(member.email, member.password)).token ?? "";

    const res = await request(`/api/v1/users/${id}/password`, {
      method: "PUT",
      token,
      body: { password: "new-password" },
    });
    expect(res.status).toBe(204);
    expect(
      (await request("/api/v1/locations", { token: memberToken })).status,
    ).toBe(401);
    expect((await signIn(member.email, member.password)).res.status).toBe(401);
    expect((await signIn(member.email, "new-password")).res.status).toBe(200);

    const missing = await request("/api/v1/users/unknown/password", {
      method: "PUT",
      token,
      body: { password: "new-password" },
    });
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({
      error: { code: "not_found" },
    });
  });

  it.each([
    { name: "keeps the keys", body: {}, expected: working },
    {
      name: "revokes the keys on request",
      body: { revokeKeys: true },
      expected: revoked,
    },
  ])("$name of a user whose password an admin resets", async (row) => {
    const app = createTestApp();
    const admin = await app.setupAdmin();
    const created = await app.request("/api/v1/users", {
      method: "POST",
      token: admin,
      body: member,
    });
    const { id } = (await created.json()) as { id: string };
    const { token } = await app.signIn(member.email, member.password);
    const theirs = await personalAccess(app, token ?? "", member.email);
    const own = await personalAccess(app, admin, "admin@example.com");

    const res = await app.request(`/api/v1/users/${id}/password`, {
      method: "PUT",
      token: admin,
      body: { password: "another-password", ...row.body },
    });

    expect(res.status).toBe(204);
    expect(await theirs()).toEqual(row.expected);
    expect(await own()).toEqual(working);
  });

  it("resets a password without an admin and ends only that person's sessions", async () => {
    const { db, clock, request, setupAdmin, signIn } = createTestApp();
    const admin = await setupAdmin("mara@example.com");
    await request("/api/v1/users", {
      method: "POST",
      token: admin,
      body: member,
    });
    const memberToken =
      (await signIn(member.email, member.password)).token ?? "";

    const reset = await resetPassword(db, clock, " Mara@Example.com ", false);

    expect(reset.name).toBe("Admin");
    expect((await request("/api/v1/session", { token: admin })).status).toBe(
      401,
    );
    expect((await signIn("mara@example.com", "password123")).res.status).toBe(
      401,
    );
    const { token } = await signIn("mara@example.com", reset.password);
    expect(
      (await request("/api/v1/users", { token: token ?? "" })).status,
    ).toBe(200);
    expect(
      (await request("/api/v1/session", { token: memberToken })).status,
    ).toBe(200);
  });

  it("names the known addresses when it resets an unknown one", async () => {
    const { db, clock, request, setupAdmin } = createTestApp();
    const token = await setupAdmin("mara@example.com");

    await expect(
      resetPassword(db, clock, "marah@example.com", false),
    ).rejects.toThrow(
      "No account has the email marah@example.com. These exist:\n  mara@example.com",
    );
    expect((await request("/api/v1/session", { token })).status).toBe(200);
  });

  it("forbids members", async () => {
    const { request, setupAdmin, signIn } = createTestApp();
    const token = await setupAdmin();
    await request("/api/v1/users", { method: "POST", token, body: member });
    const memberToken =
      (await signIn(member.email, member.password)).token ?? "";

    const list = await request("/api/v1/users", { token: memberToken });
    expect(list.status).toBe(403);
    expect(await list.json()).toMatchObject({ error: { code: "forbidden" } });
    const create = await request("/api/v1/users", {
      method: "POST",
      token: memberToken,
      body: { ...member, email: "x@example.com" },
    });
    expect(create.status).toBe(403);
    const me = (await (await request("/api/v1/users", { token })).json())
      .items[0].id;
    const role = await request(`/api/v1/users/${me}/role`, {
      method: "PUT",
      token: memberToken,
      body: { role: "member" },
    });
    expect(role.status).toBe(403);
    const remove = await request(`/api/v1/users/${me}`, {
      method: "DELETE",
      token: memberToken,
    });
    expect(remove.status).toBe(403);
  });

  it("makes a member an admin and takes the role away again", async () => {
    const { request, setupAdmin, signIn } = createTestApp();
    const token = await setupAdmin();
    const { id } = await (
      await request("/api/v1/users", { method: "POST", token, body: member })
    ).json();
    const memberToken =
      (await signIn(member.email, member.password)).token ?? "";
    const setRole = (role: string, as = token, userId = id) =>
      request(`/api/v1/users/${userId}/role`, {
        method: "PUT",
        token: as,
        body: { role },
      });

    const promoted = await setRole("admin");
    expect(promoted.status).toBe(200);
    expect(await promoted.json()).toMatchObject({ id, role: "admin" });
    expect(
      (await request("/api/v1/users", { token: memberToken })).status,
    ).toBe(200);

    expect((await setRole("member")).status).toBe(200);
    expect(
      (await request("/api/v1/users", { token: memberToken })).status,
    ).toBe(403);

    expect((await setRole("owner")).status).toBe(400);
    expect((await setRole("admin", token, "unknown")).status).toBe(404);
  });

  it("never demotes the last admin", async () => {
    const { request, setupAdmin, signIn } = createTestApp();
    const token = await setupAdmin();
    const users = async () =>
      (await (await request("/api/v1/users", { token })).json()).items;
    const [admin] = await users();
    const demoteAdmin = (as: string) =>
      request(`/api/v1/users/${admin.id}/role`, {
        method: "PUT",
        token: as,
        body: { role: "member" },
      });

    const res = await demoteAdmin(token);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: { code: "last_admin" } });

    const { id } = await (
      await request("/api/v1/users", { method: "POST", token, body: member })
    ).json();
    await request(`/api/v1/users/${id}/role`, {
      method: "PUT",
      token,
      body: { role: "admin" },
    });
    const secondToken =
      (await signIn(member.email, member.password)).token ?? "";
    expect((await demoteAdmin(secondToken)).status).toBe(200);
    expect(
      (
        await request(`/api/v1/users/${id}/role`, {
          method: "PUT",
          token: secondToken,
          body: { role: "member" },
        })
      ).status,
    ).toBe(409);
  });

  it("removes a user with their reading history but keeps their books", async () => {
    const { db, request, setupAdmin, signIn } = createTestApp();
    const token = await setupAdmin();
    const { id } = await (
      await request("/api/v1/users", { method: "POST", token, body: member })
    ).json();
    const memberToken =
      (await signIn(member.email, member.password)).token ?? "";
    const adminId = db
      .select()
      .from(user)
      .where(eq(user.role, "admin"))
      .get()?.id;

    const added = (
      await (
        await request("/api/v1/books", {
          method: "POST",
          token: memberToken,
          body: { title: "Added by Ben", copy: {} },
        })
      ).json()
    ).id;
    const onlyRead = db
      .insert(book)
      .values({ title: "Only read by Ben" })
      .returning()
      .get().id;
    const sharedRead = db
      .insert(book)
      .values({ title: "Read by both" })
      .returning()
      .get().id;
    const read = (userId: string, bookId: string) =>
      db
        .insert(reading)
        .values({ userId, bookId, status: "reading" })
        .returning()
        .get();
    const session = read(id, added);
    db.insert(readingProgress)
      .values({ readingId: session.id, date: "2026-11-01", page: 12 })
      .run();
    read(id, onlyRead);
    read(id, sharedRead);
    read(adminId ?? "", sharedRead);
    const bookmark = (userId: string, bookId: string) =>
      db
        .insert(mark)
        .values({
          id: randomUUID(),
          userId,
          bookId,
          format: "pdf",
          locator: "1",
        })
        .run();
    bookmark(id, onlyRead);
    const onlyMarked = db
      .insert(book)
      .values({ title: "Only bookmarked by Ben" })
      .returning()
      .get().id;
    bookmark(id, onlyMarked);

    const res = await request(`/api/v1/users/${id}`, {
      method: "DELETE",
      token,
    });
    expect(res.status).toBe(204);

    expect(db.select().from(user).where(eq(user.id, id)).all()).toEqual([]);
    expect(
      db.select().from(reading).where(eq(reading.userId, id)).all(),
    ).toEqual([]);
    expect(db.select().from(readingProgress).all()).toEqual([]);
    expect(
      db
        .select({ id: book.id, createdBy: book.createdBy })
        .from(book)
        .all()
        .sort((a, b) => a.id.localeCompare(b.id)),
    ).toEqual(
      [
        { id: added, createdBy: null },
        { id: sharedRead, createdBy: null },
      ].sort((a, b) => a.id.localeCompare(b.id)),
    );
    expect(db.select().from(copy).where(eq(copy.bookId, added)).all()).toEqual([
      expect.objectContaining({ createdBy: null }),
    ]);
    expect(
      (await request("/api/v1/locations", { token: memberToken })).status,
    ).toBe(401);
    expect((await signIn(member.email, member.password)).res.status).toBe(401);

    const missing = await request(`/api/v1/users/${id}`, {
      method: "DELETE",
      token,
    });
    expect(missing.status).toBe(404);
  });

  it("does not let an admin remove their own account", async () => {
    const { db, request, setupAdmin } = createTestApp();
    const token = await setupAdmin();
    const adminId = db.select().from(user).get()?.id;
    const res = await request(`/api/v1/users/${adminId}`, {
      method: "DELETE",
      token,
    });
    expect(res.status).toBe(409);
    expect(await db.$count(user)).toBe(1);
  });

  it("never removes the last admin", async () => {
    const { db, paths, clock, request, setupAdmin } = createTestApp();
    const token = await setupAdmin();
    const { id } = await (
      await request("/api/v1/users", { method: "POST", token, body: member })
    ).json();
    const adminId = db
      .select()
      .from(user)
      .where(eq(user.role, "admin"))
      .get()?.id;
    // The route only lets admins remove others, so with one admin this case
    // cannot be reached over HTTP; the service guards it all the same.
    await expect(
      removeUser(db, paths, clock, id, adminId ?? "", false),
    ).rejects.toMatchObject({
      status: 409,
    });
    expect(await db.$count(user)).toBe(2);
  });

  it("leaves no way around these rules through Better Auth's admin API", async () => {
    const { auth, request, setupAdmin } = createTestApp();
    const token = await setupAdmin();
    const endpoints = Object.values(auth.api).filter((endpoint) =>
      endpoint.path?.startsWith("/admin/"),
    );
    expect(endpoints).toHaveLength(15);
    for (const { path, options } of endpoints) {
      const method = [options.method].flat()[0];
      const res = await request(`/api/auth${path}`, {
        method,
        token,
        body: method === "GET" ? undefined : {},
      });
      expect(res.status, path).toBe(404);
    }
  });
});
