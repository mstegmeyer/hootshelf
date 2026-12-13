import type { AppType } from "@hootshelf/server";
import { hc } from "hono/client";

/** Typed client for `/api/v1` that signs in with a bearer token, not cookies. */
export function createApi(
  baseUrl: string,
  token?: string,
  fetchImpl?: typeof fetch,
) {
  return hc<AppType>(baseUrl, {
    ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
    init: { credentials: "omit" },
    ...(fetchImpl ? { fetch: fetchImpl } : {}),
  }).api.v1;
}
