import { createMcpHandler } from "@modelcontextprotocol/server";
import { Hono } from "hono";
import { ApiError } from "../../api/errors.ts";
import type { PublicEnv } from "../../api/router.ts";
import type { Passes } from "../api-keys/passes.ts";
import { sentKey, verifyApiKey } from "../api-keys/service.ts";
import { resolveCatalogues } from "../catalogues/service.ts";
import { downloadCover } from "../metadata/service.ts";
import { apiFor, type FetchApp } from "./api.ts";
import { createMcpServer } from "./server.ts";

// The return type is written out, or `AppType` refers to itself.
export function createMcpRoutes(
  fetchApp: FetchApp,
  passes: Passes,
): Hono<PublicEnv> {
  return new Hono<PublicEnv>().all("/", (c) => {
    const secret = sentKey(c.req.header("authorization"));
    const caller = secret ? verifyApiKey(c.var.db, c.var.clock, secret) : null;
    if (!secret || !caller) {
      c.header("www-authenticate", "Bearer");
      throw new ApiError(401, "unauthorized", "Not signed in");
    }
    // Checks neither Host nor Origin: a home server is reached under any name,
    // and only a key, which no browser sends by itself, gets this far.
    return createMcpHandler(
      () =>
        createMcpServer({
          api: apiFor(fetchApp, secret),
          access: caller.apiKey.access,
          address: c.var.config.baseUrl ?? new URL(c.req.url).origin,
          issuePass: (target) => passes.issue(caller.apiKey.id, target),
          loadCover: async (url) => {
            const { db, config } = c.var;
            const catalogues = resolveCatalogues(db, config.catalogues);
            return (await downloadCover(catalogues, url)).bytes;
          },
        }),
      { onerror: (error) => console.error(error) },
    ).fetch(c.req.raw);
  });
}
