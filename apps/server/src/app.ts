import { serveStatic } from "@hono/node-server/serve-static";
import { APIError } from "better-auth/api";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ApiError, type ErrorCode, errorBody } from "./api/errors.ts";
import { apiDescription } from "./api/openapi.ts";
import { createPublicRouter, type PublicEnv } from "./api/router.ts";
import { version, webRoot } from "./config.ts";
import type { Deps } from "./deps.ts";
import { features } from "./features/index.ts";
import { instanceRoutes } from "./features/instance/routes.ts";
import { publicSessionRoutes } from "./features/session/routes.ts";

const requireUser = createMiddleware<PublicEnv>(async (c, next) => {
  if (!c.var.user) throw new ApiError(401, "unauthorized", "Not signed in");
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

export function createApp(deps: Deps) {
  const { auth } = deps;
  const app = createPublicRouter();

  app.use("/api/*", async (c, next) => {
    c.set("config", deps.config);
    c.set("paths", deps.paths);
    c.set("clock", deps.clock);
    c.set("db", deps.db);
    c.set("auth", auth);
    await next();
  });
  app.use("/api/v1/*", async (c, next) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    c.set("user", session?.user ?? null);
    await next();
  });

  app.doc("/api/v1/openapi.json", {
    openapi: "3.1.0",
    info: { title: "Hootshelf API", version, description: apiDescription },
  });

  const routes = app
    .route("/api/v1", instanceRoutes)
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
    const root = webRoot;
    app.use("*", serveStatic({ root }));
    app.get("*", async (c, next) =>
      c.req.path.startsWith("/api/")
        ? next()
        : serveStatic({ root, path: "index.html" })(c, next),
    );
  }

  return routes;
}

export type AppType = ReturnType<typeof createApp>;
export type { ErrorCode } from "./api/errors.ts";
