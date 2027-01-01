import { describe, expect, it } from "vitest";
import { createTestApp } from "../../test/app.ts";
import { testClock } from "../../test/clock.ts";

describe("instance", () => {
  it("reports health", async () => {
    const { request } = createTestApp();
    const res = await request("/api/v1/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "ok" });
  });

  it("reports 503 from health when the database is unreadable", async () => {
    const { request, db } = createTestApp();
    db.$client.close();
    const res = await request("/api/v1/health");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "error" });
  });

  it("requires setup on a fresh instance and not afterwards", async () => {
    const { request, setupAdmin } = createTestApp();
    expect(await (await request("/api/v1/instance")).json()).toMatchObject({
      setupRequired: true,
    });
    await setupAdmin();
    expect(await (await request("/api/v1/instance")).json()).toMatchObject({
      setupRequired: false,
    });
  });

  it("reports the sync formats before anyone signs in", async () => {
    const { request } = createTestApp();
    expect(await (await request("/api/v1/instance")).json()).toMatchObject({
      syncFormats: [3, 4, 5, 6, 7, 8, 9, 10, 11],
    });
  });

  it("offers the buy link by default", async () => {
    const { request } = createTestApp();
    expect(await (await request("/api/v1/instance")).json()).toMatchObject({
      capabilities: {
        buyLink: true,
      },
    });
  });

  it("hides the buy link with BUY_LINK=off", async () => {
    const { request } = createTestApp({ BUY_LINK: "off" });
    expect(await (await request("/api/v1/instance")).json()).toMatchObject({
      capabilities: {
        buyLink: false,
      },
    });
  });

  it("no longer reports the buy link at the top level", async () => {
    const { request } = createTestApp();
    const body = await (await request("/api/v1/instance")).json();
    expect(body).not.toHaveProperty("buyLink");
  });

  it("reports serverTime from the clock and structured capabilities", async () => {
    const at = Date.parse("2026-12-14T08:00:00Z");
    const { request } = createTestApp(undefined, { clock: testClock(at) });
    expect(await (await request("/api/v1/instance")).json()).toMatchObject({
      serverTime: at,
      capabilities: {
        buyLink: true,
      },
    });
  });

  it("reports its features under capabilities", async () => {
    const { request } = createTestApp();
    const body = await (await request("/api/v1/instance")).json();
    expect(body.capabilities).toEqual({
      buyLink: true,
      wishlistSharing: true,
      wishlistLinks: true,
      marks: true,
      highlights: true,
      playerSettings: true,
      transcripts: true,
      readFormat: true,
      revokeKeys: true,
      coversByTitle: true,
      reopenKeepsReview: true,
      wantOrder: true,
      compareDetails: true,
    });
  });

  it("describes the demo accounts with DEMO=on", async () => {
    const { request } = createTestApp({ DEMO: "on" });
    const body = await (await request("/api/v1/instance")).json();
    expect(body.demo).toEqual({
      password: "hootshelf",
      accounts: [
        {
          name: "Mara",
          email: "mara@example.com",
          role: "admin",
          language: null,
        },
        {
          name: "Ben",
          email: "ben@example.com",
          role: "member",
          language: "en",
        },
        {
          name: "Theo",
          email: "theo@example.com",
          role: "member",
          language: "de",
        },
        {
          name: "Léa",
          email: "lea@example.com",
          role: "member",
          language: "fr",
        },
        {
          name: "Lucía",
          email: "lucia@example.com",
          role: "member",
          language: "es",
        },
        {
          name: "Giulia",
          email: "giulia@example.com",
          role: "member",
          language: "it",
        },
        {
          name: "Sanne",
          email: "sanne@example.com",
          role: "member",
          language: "nl",
        },
      ],
    });
  });

  it("has no demo otherwise", async () => {
    const { request } = createTestApp();
    const body = await (await request("/api/v1/instance")).json();
    expect(body).not.toHaveProperty("demo");
  });

  it("creates a signed-in admin once", async () => {
    const { request } = createTestApp();
    const body = {
      name: "Ada",
      email: "Ada@Example.com",
      password: "password123",
    };
    const res = await request("/api/v1/setup", { method: "POST", body });
    expect(res.status).toBe(201);
    const cookie = res.headers.get("set-cookie")?.split(";")[0] ?? "";
    expect(cookie).toContain("session_token");

    const session = await request("/api/v1/session", {
      headers: { cookie },
    });
    expect(await session.json()).toMatchObject({
      user: { email: "ada@example.com", role: "admin" },
    });

    const again = await request("/api/v1/setup", { method: "POST", body });
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({
      error: { code: "setup_done", message: "Setup is already complete" },
    });
  });

  it("rejects invalid setup input with 400", async () => {
    const { request } = createTestApp();
    const res = await request("/api/v1/setup", {
      method: "POST",
      body: { name: "", email: "nope", password: "long-enough" },
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: { code: "validation_failed" },
    });

    const short = await request("/api/v1/setup", {
      method: "POST",
      body: { name: "Ada", email: "ada@example.com", password: "short" },
    });
    expect(short.status).toBe(400);
    expect(await short.json()).toMatchObject({
      error: { code: "password_too_short" },
    });
  });

  it("serves the OpenAPI document", async () => {
    const { request } = createTestApp();
    const doc = await (await request("/api/v1/openapi.json")).json();
    expect(Object.keys(doc.paths)).toEqual(
      expect.arrayContaining([
        "/api/v1/setup",
        "/api/v1/users",
        "/api/v1/users/{id}/password",
      ]),
    );
  });

  it("describes the routes that send files", async () => {
    const { request } = createTestApp();
    const doc = await (await request("/api/v1/openapi.json")).json();
    const types = (path: string, status = "200") =>
      Object.keys(doc.paths[path]?.get?.responses?.[status]?.content ?? {});
    expect(types("/api/v1/files/{fileId}")).toContain("application/pdf");
    expect(types("/api/v1/files/{fileId}", "206")).toContain(
      "application/epub+zip",
    );
    expect(types("/api/v1/files/{fileId}/tracks/{position}")).toContain(
      "audio/mpeg",
    );
    expect(types("/api/v1/books/{id}/cover")).toEqual(["image/jpeg"]);
    expect(types("/api/v1/uploads/{id}/cover").length).toBeGreaterThan(0);
    expect(doc.paths["/api/v1/uploads/{id}/files"]?.put).toBeDefined();
  });
});
