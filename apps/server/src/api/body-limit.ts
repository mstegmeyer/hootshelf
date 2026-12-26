import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { ApiError } from "./errors.ts";

/** Most bytes a request body may have, apart from the routes that take files. */
export const maxBodyBytes = 2 * 1024 * 1024;

const megabytes = (bytes: number) => bytes / 1024 / 1024;

/**
 * Refuses a body over `maxSize` bytes before anything reads it whole: from
 * its `Content-Length`, or while it arrives when it has none.
 */
export const limitBody = (maxSize: number, tooLarge: () => ApiError) =>
  bodyLimit({
    maxSize,
    onError: () => {
      throw tooLarge();
    },
  });

/** Routes that take files, with limits of their own: `PUT` of these paths. */
const takesFiles = [
  /^\/api\/v1\/uploads\/[^/]+\/files$/,
  /^\/api\/v1\/books\/[^/]+\/cover$/,
  /^\/api\/v1\/files\/[^/]+\/transcript$/,
];

const takesFile = (c: Context) =>
  c.req.method === "PUT" && takesFiles.some((path) => path.test(c.req.path));

const limitJson = limitBody(
  maxBodyBytes,
  () =>
    new ApiError(
      413,
      "body_too_large",
      `Request bodies can be up to ${megabytes(maxBodyBytes)} MB`,
    ),
);

/** 413 `body_too_large` for a body over `maxBodyBytes`, except where files come in. */
export const limitRequestBodies = createMiddleware(async (c, next) =>
  takesFile(c) ? next() : limitJson(c, next),
);
