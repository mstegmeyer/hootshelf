import { serveStatic } from "@hono/node-server/serve-static";
import { APIError } from "better-auth/api";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { limitRequestBodies } from "./api/body-limit.ts";
import { ApiError, type ErrorCode, errorBody } from "./api/errors.ts";
import { apiDescription } from "./api/openapi.ts";
import { createPublicRouter, type PublicEnv } from "./api/router.ts";
import { version } from "./config.ts";
import type { Deps } from "./deps.ts";
import { features } from "./features/index.ts";
import { createInstanceRoutes } from "./features/instance/routes.ts";
import { publicSessionRoutes } from "./features/session/routes.ts";

const requireUser = createMiddleware<PublicEnv>(async (c, next) => {
  const session = await c.var.auth.api.getSession({
    headers: c.req.raw.headers,
  });
  if (!session?.user) throw new ApiError(401, "unauthorized", "Not signed in");
  c.set("user", session.user);
  await next();
});

// For errors of libraries, which carry no code of ours.
const codeForStatus: Record<number, ErrorCode> = {
  400: "bad_request",
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  409: "conflict",
};

/** Sent with every response unless a route sets its own. */
const securityHeaders = {
  // A file is only ever what its Content-Type says, never sniffed as a page.
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "same-origin",
};

const isApiPath = (path: string) => path === "/api" || path.startsWith("/api/");

export function createApp(deps: Deps) {
  const { auth } = deps;
  const app = createPublicRouter();

  app.use("*", async (c, next) => {
    await next();
    for (const [name, value] of Object.entries(securityHeaders)) {
      if (!c.res.headers.has(name)) c.res.headers.set(name, value);
    }
  });
  app.use("/api/*", limitRequestBodies);
  app.use("/api/*", async (c, next) => {
    c.set("config", deps.config);
    c.set("paths", deps.paths);
    c.set("clock", deps.clock);
    c.set("db", deps.db);
    c.set("auth", auth);
    await next();
  });

  app.doc("/api/v1/openapi.json", {
    openapi: "3.1.0",
    info: { title: "Hootshelf API", version, description: apiDescription },
  });

  const routes = app
    .route("/api/v1", createInstanceRoutes())
    .route("/api/v1", publicSessionRoutes)
    .use("/api/v1/*", requireUser)
    .route("/api/v1", features);

  app.notFound((c) => c.json(errorBody("not_found", "Not found"), 404));

  app.onError((err, c) => {
    if (err instanceof ApiError) {
      return c.json(errorBody(err.code, err.message, err.details), err.status);
    }
    if (err instanceof APIError || err instanceof HTTPException) {
      const status = (
        err instanceof APIError ? err.statusCode : err.status
      ) as ContentfulStatusCode;
      return c.json(
        errorBody(codeForStatus[status] ?? "bad_request", err.message),
        status,
      );
    }
    console.error(err);
    return c.json(errorBody("internal", "Internal server error"), 500);
  });

  if (deps.config.production) {
    const root = deps.paths.webDir;
    // Vite puts a hash of the content into each name under /assets.
    app.get("/assets/*", async (c, next) => {
      await next();
      if (c.res.ok) {
        c.res.headers.set(
          "cache-control",
          "public, max-age=31536000, immutable",
        );
      }
    });
    app.get("/assets/*", serveStatic({ root }));
    // An asset of an older build is gone, not the app's page.
    app.get("/assets/*", (c) => c.notFound());
    app.get("*", async (c, next) => {
      // Unknown API paths answer with the API's 404.
      if (isApiPath(c.req.path)) return c.notFound();
      await next();
      // The page names the current build's assets, so it is asked for again.
      if (c.res.headers.get("content-type")?.startsWith("text/html")) {
        c.res.headers.set("cache-control", "no-cache");
      } else if (c.res.ok) {
        // The icons and the manifest keep their names across builds: a day
        // without asking again, so a change reaches phones the next day.
        c.res.headers.set("cache-control", "public, max-age=86400");
        if (c.req.path.endsWith(".webmanifest")) {
          c.res.headers.set("content-type", "application/manifest+json");
        }
      }
    });
    app.get("*", serveStatic({ root }));
    app.get("*", serveStatic({ root, path: "index.html" }));
  }

  return routes;
}

export type AppType = ReturnType<typeof createApp>;
export type { ErrorCode } from "./api/errors.ts";
