import type { AppType } from "@hootshelf/server";
import { hc } from "hono/client";

/** Typed client for `/api/v1` that signs in with a bearer token, not cookies. */
export function createApi(
  baseUrl: string,
  token?: string,
  fetchImpl?: typeof fetch,
) {
  return hc<AppType>(baseUrl, {
    headers: {
      // Android's HTTP client would keep answers on disk after signing out.
      // Not fetch's `cache` option, which React Native turns into a `_=` query.
      "Cache-Control": "no-store",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    init: { credentials: "omit" },
    ...(fetchImpl ? { fetch: fetchImpl } : {}),
  }).api.v1;
}
