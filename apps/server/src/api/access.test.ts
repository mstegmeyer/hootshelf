import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createTestApp } from "../test/app.ts";

/**
 * The routes that answer without sign-in. Each is mounted before
 * `requireUser` in `app.ts`; every other `/api/v1` route needs a session.
 */
const publicRoutes = [
  "GET /api/v1/health",
  "GET /api/v1/instance",
  "GET /api/v1/openapi.json",
  "GET /api/v1/wishlist/:token",
  "GET /api/v1/wishlist/:token/books/:id/cover",
  "PUT /api/v1/wishlist/:token/books/:id/mark",
  "DELETE /api/v1/wishlist/:token/books/:id/mark",
  "POST /api/v1/session",
  "POST /api/v1/setup",
];

/** Path parameters that are numbers rather than ids. */
const numberParams = new Set(["position"]);

const withParams = (path: string) =>
  path.replace(/:(\w+)(\{[^}]*\})?/g, (_, name: string) =>
    numberParams.has(name) ? "1" : randomUUID(),
  );

/** Every route the app registers under `/api/v1`, without middleware. */
function apiRoutes() {
  const { app } = createTestApp();
  const routes = app.routes
    .filter((r) => r.method !== "ALL" && r.path.startsWith("/api/v1/"))
    .map((r) => `${r.method} ${r.path}`);
  return [...new Set(routes)].sort();
}

async function requestWithoutSession(route: string) {
  const { request } = createTestApp();
  const [method = "", path = ""] = route.split(" ");
  const takesBody = !["GET", "HEAD", "OPTIONS"].includes(method);
  return request(withParams(path), {
    method,
    body: takesBody ? {} : undefined,
  });
}

describe("access to /api/v1", () => {
  const routes = apiRoutes();

  it("finds the app's routes", () => {
    expect(routes.length).toBeGreaterThan(publicRoutes.length);
    for (const route of publicRoutes) expect(routes).toContain(route);
  });

  it.each(routes.filter((route) => !publicRoutes.includes(route)))(
    "%s requires sign-in",
    async (route) => {
      const res = await requestWithoutSession(route);
      expect(res.status, `${route} answered without sign-in`).toBe(401);
      expect(await res.json()).toMatchObject({
        error: { code: "unauthorized" },
      });
    },
  );

  it.each(publicRoutes)("%s answers without sign-in", async (route) => {
    const res = await requestWithoutSession(route);
    expect(res.status, `${route} is no longer public`).not.toBe(401);
  });
});
