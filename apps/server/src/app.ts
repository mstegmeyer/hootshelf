import type { HttpBindings } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { APIError } from "better-auth/api";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { limitRequestBodies } from "./api/body-limit.ts";
import { ApiError, type ErrorCode, errorBody } from "./api/errors.ts";
import { apiDescription } from "./api/openapi.ts";
import { refuseForeignChanges } from "./api/origin.ts";
import { createPublicRouter, type PublicEnv } from "./api/router.ts";
import { extractClientAddress } from "./auth.ts";
import { version } from "./config.ts";
import type { Deps } from "./deps.ts";
import { keyMay, keyNotAllowed } from "./features/api-keys/limits.ts";
import {
  createPasses,
  type Passes,
  passMay,
  passPrefix,
} from "./features/api-keys/passes.ts";
import {
  findApiKey,
  sentBearer,
  sentKey,
  verifyApiKey,
} from "./features/api-keys/service.ts";
import {
  type BasicAuthRateLimiter,
  createBasicAuthRateLimiter,
  parseBasicAuth,
  verifyAppPassword,
} from "./features/app-passwords/service.ts";
import { features } from "./features/index.ts";
import { createInstanceRoutes } from "./features/instance/routes.ts";
import { createKosyncRoutes } from "./features/kosync/routes.ts";
import { createMcpRoutes } from "./features/mcp/routes.ts";
import { createOpdsRoutes } from "./features/opds/routes.ts";
import { publicSessionRoutes } from "./features/session/routes.ts";
import { wishPage } from "./features/wishlist/page.ts";
import { createPublicWishlistRoutes } from "./features/wishlist/public-routes.ts";

/** API endpoints that OPDS entries link to (e-book downloads and book covers). */
const isOpdsLinkedAsset = (method: string, path: string) =>
  (method === "GET" || method === "HEAD") &&
  (/^\/api\/v1\/files\/[^/]+$/.test(path) ||
    /^\/api\/v1\/books\/[^/]+\/cover$/.test(path));

function createRequireUser(rateLimiter: BasicAuthRateLimiter, passes: Passes) {
  return createMiddleware<PublicEnv>(async (c, next) => {
    const authHeader = c.req.header("authorization");
    if (
      authHeader &&
      /^Basic\s+/i.test(authHeader) &&
      isOpdsLinkedAsset(c.req.method, c.req.path)
    ) {
      const env = c.env as Partial<HttpBindings> | undefined;
      const ip =
        extractClientAddress(
          c.req.raw.headers,
          env?.incoming?.socket.remoteAddress,
          c.var.config.trustProxy,
        ) ?? "unknown";
      const now = c.var.clock.now();
      const credentials = parseBasicAuth(authHeader);
      const email = credentials?.email ?? "";
      const status = rateLimiter.check(ip, email, now);
      if (status.limited) {
        c.header("retry-after", String(status.retryAfterSeconds));
        throw new ApiError(429, "too_many_requests", "Too many requests");
      }
      const verified = credentials
        ? verifyAppPassword(
            c.var.db,
            c.var.clock,
            credentials.email,
            credentials.secret,
          )
        : null;
      if (!verified) {
        rateLimiter.recordFailure(ip, email, now);
        c.header("www-authenticate", 'Basic realm="Hootshelf"');
        throw new ApiError(401, "unauthorized", "Not signed in");
      }
      c.set("user", verified);
      await next();
      return;
    }

    const secret = sentKey(authHeader);
    const passSecret = sentBearer(authHeader, passPrefix);
    if (secret || passSecret) {
      const pass = passSecret ? passes.find(passSecret) : null;
      const caller = secret
        ? verifyApiKey(c.var.db, c.var.clock, secret)
        : pass && findApiKey(c.var.db, pass.keyId);
      if (!caller) throw new ApiError(401, "unauthorized", "Not signed in");
      const { method, path } = c.req;
      if (pass && !passMay(pass.target, method, path)) {
        throw keyNotAllowed(
          "This pass opens only its own upload, file or cover",
        );
      }
      if (!keyMay(caller.apiKey.access, method, path)) throw keyNotAllowed();
      c.set("user", caller.user);
      c.set("apiKey", caller.apiKey);
      await next();
      return;
    }

    const session = await c.var.auth.api.getSession({
      headers: c.req.raw.headers,
    });
    if (!session?.user)
      throw new ApiError(401, "unauthorized", "Not signed in");
    c.set("user", session.user);
    await next();
  });
}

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
  // The reader shows an EPUB as `blob:` pages of the app's own origin. They
  // inherit this policy, and it alone keeps a book's scripts from running with
  // the session of whoever reads it. A book loads only its own files, so it
  // cannot pass off another site's page as Hootshelf, nor tell another server
  // that it is being read.
  "content-security-policy": [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' blob:",
    "img-src 'self' blob: data:",
    "font-src 'self' blob: data:",
    "media-src 'self' blob:",
    "connect-src 'self' blob:",
    "frame-src blob:",
    "object-src blob:",
    "form-action 'self'",
    "base-uri 'none'",
  ].join("; "),
  // A file is only ever what its Content-Type says, never sniffed as a page.
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "same-origin",
};

/**
 * For the worker that transcribes, and no other response: a worker has the
 * policy of its own script. It compiles WebAssembly and loads the model from
 * Hugging Face, which no page may.
 */
const transcriberPolicy =
  "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co";
const isTranscriberScript = (path: string) =>
  /^\/assets\/transcriber-[\w-]+\.js$/.test(path);

/**
 * For a shared wishlist's page and routes, which strangers open: kept out of
 * search engines, and its address, which is the key, out of the bookshop's
 * referrer.
 */
const sharedPageHeaders = createMiddleware(async (c, next) => {
  await next();
  c.res.headers.set("x-robots-tag", "noindex, nofollow");
  c.res.headers.set("referrer-policy", "no-referrer");
});

const isApiPath = (path: string) => path === "/api" || path.startsWith("/api/");
const isOpdsPath = (path: string) =>
  path === "/opds" || path.startsWith("/opds/");
const isKosyncPath = (path: string) =>
  path === "/kosync" || path.startsWith("/kosync/");
const isMcpPath = (path: string) => path === "/mcp" || path.startsWith("/mcp/");
/** Where clients of `/mcp` look for a sign-in with OAuth, which there is not. */
const isWellKnownPath = (path: string) => path.startsWith("/.well-known/");

export function createApp(deps: Deps) {
  const { auth } = deps;
  const app = createPublicRouter();
  const basicAuthRateLimiter = createBasicAuthRateLimiter();
  const passes = createPasses(deps.clock);
  const requireUser = createRequireUser(basicAuthRateLimiter, passes);

  const attachDeps = createMiddleware<PublicEnv>(async (c, next) => {
    c.set("config", deps.config);
    c.set("paths", deps.paths);
    c.set("clock", deps.clock);
    c.set("db", deps.db);
    c.set("auth", auth);
    c.set("startId", deps.startId);
    await next();
  });

  app.use("*", async (c, next) => {
    await next();
    for (const [name, value] of Object.entries(securityHeaders)) {
      if (!c.res.headers.has(name)) c.res.headers.set(name, value);
    }
  });
  app.use("/api/*", limitRequestBodies);
  // What a route does not allow to be kept, no cache or phone keeps.
  app.use("/api/*", async (c, next) => {
    await next();
    if (!c.res.headers.has("cache-control")) {
      c.res.headers.set("cache-control", "no-store");
    }
  });
  app.use("/api/v1/*", refuseForeignChanges(deps.config));
  app.use("/api/v1/wishlist/*", sharedPageHeaders);
  app.use("/wish/*", sharedPageHeaders);
  app.use("/api/*", attachDeps);
  app.use("/opds", attachDeps);
  app.use("/opds/*", attachDeps);
  app.use("/kosync/*", limitRequestBodies);
  app.use("/kosync/*", attachDeps);
  app.use("/mcp", limitRequestBodies, attachDeps);

  app.route("/opds", createOpdsRoutes(basicAuthRateLimiter));
  app.route("/kosync", createKosyncRoutes(basicAuthRateLimiter));
  app.route("/mcp", createMcpRoutes(app.request, passes));

  app.doc("/api/v1/openapi.json", {
    openapi: "3.1.0",
    info: { title: "Hootshelf API", version, description: apiDescription },
  });

  const routes = app
    .route("/api/v1", createInstanceRoutes())
    .route("/api/v1", publicSessionRoutes)
    .route("/api/v1", createPublicWishlistRoutes())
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
        if (isTranscriberScript(c.req.path)) {
          c.res.headers.set("content-security-policy", transcriberPolicy);
        }
      }
    });
    app.get("/assets/*", serveStatic({ root, precompressed: true }));
    // An asset of an older build is gone, not the app's page.
    app.get("/assets/*", (c) => c.notFound());
    app.get("*", async (c, next) => {
      // Unknown paths of an API answer with 404, not the web app.
      if (
        [isApiPath, isOpdsPath, isKosyncPath, isMcpPath, isWellKnownPath].some(
          (is) => is(c.req.path),
        )
      ) {
        return c.notFound();
      }
      await next();
      // The page names the current build's assets, so it is asked for again.
      if (c.res.headers.get("content-type")?.startsWith("text/html")) {
        c.res.headers.set("cache-control", "no-cache");
      } else if (c.res.ok) {
        // The icons, the manifest and `theme.js` keep their names across
        // builds: a day without asking again, so a change reaches phones the
        // next day.
        c.res.headers.set("cache-control", "public, max-age=86400");
        if (c.req.path.endsWith(".webmanifest")) {
          c.res.headers.set("content-type", "application/manifest+json");
        }
      }
    });
    app.get("/wish/:token", (c) => c.html(wishPage(root, c.req.raw.headers)));
    app.get("*", serveStatic({ root }));
    app.get("*", serveStatic({ root, path: "index.html" }));
  }

  return routes;
}

export type AppType = ReturnType<typeof createApp>;
export type { ErrorCode } from "./api/errors.ts";
