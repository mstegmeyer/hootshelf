import { csrf } from "hono/csrf";
import { createMiddleware } from "hono/factory";
import type { Config } from "../config.ts";
import { ApiError } from "./errors.ts";

/**
 * 403 `forbidden` for a change that a page of another origin, also another port
 * or subdomain, can send with the session cookie without the browser asking
 * first: a POST without a body, or with a form's or plain text's content type.
 */
export function refuseForeignChanges({
  baseUrl,
  trustedOrigins,
}: Pick<Config, "baseUrl" | "trustedOrigins">) {
  const trusted = new Set(
    [...(baseUrl ? [baseUrl] : []), ...trustedOrigins].map(
      (url) => new URL(url).origin,
    ),
  );
  const check = csrf({
    origin: (origin, c) => {
      let url: URL;
      try {
        url = new URL(origin);
      } catch {
        return false;
      }
      // Not the scheme: behind a proxy that ends TLS, the server sees HTTP.
      return url.host === c.req.header("host") || trusted.has(url.origin);
    },
  });
  return createMiddleware(async (c, next) => {
    // No page can send a bearer token unasked. Basic credentials it can: the
    // browser attaches those it remembers by itself.
    const bearer = /^Bearer\s/i.test(c.req.header("authorization") ?? "");
    // Hono would check a DELETE without a body too.
    if (c.req.method === "POST" && !bearer) {
      await check(c, async () => {}).catch(() => {
        throw new ApiError(
          403,
          "forbidden",
          "Refused a request from another origin. Behind a proxy, set BASE_URL",
        );
      });
    }
    await next();
  });
}
