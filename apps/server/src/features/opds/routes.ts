import type { HttpBindings } from "@hono/node-server";
import { Hono } from "hono";
import type { AppEnv } from "../../api/router.ts";
import { extractClientAddress } from "../../auth.ts";
import {
  type BasicAuthRateLimiter,
  parseBasicAuth,
  verifyAppPassword,
} from "../app-passwords/service.ts";
import {
  defaultOpdsLimit,
  listAuthorsWithEbooks,
  listEbooksByAuthor,
  listEbooksByGenre,
  listGenresWithEbooks,
  listRecentEbooks,
  listWantToReadEbooks,
  maxOpdsLimit,
  searchEbooks,
} from "./service.ts";
import {
  OPDS_ACQ_TYPE,
  OPDS_NAV_TYPE,
  OPENSEARCH_TYPE,
  serializeAcquisitionFeed,
  serializeNavigationFeed,
  serializeOpenSearch,
} from "./xml.ts";

const NAV_CONTENT_TYPE = `${OPDS_NAV_TYPE};charset=utf-8`;
const ACQ_CONTENT_TYPE = `${OPDS_ACQ_TYPE};charset=utf-8`;
const OPENSEARCH_CONTENT_TYPE = `${OPENSEARCH_TYPE};charset=utf-8`;

function parseLimit(raw: string | undefined): number {
  if (!raw) return defaultOpdsLimit;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return defaultOpdsLimit;
  return Math.min(parsed, maxOpdsLimit);
}

function buildHref(
  basePath: string,
  params: Record<string, string | undefined>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) search.set(key, value);
  }
  const qs = search.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

function feedUpdated(
  entries: { updated: string }[],
  fallbackMs: number,
): string {
  let latest = "";
  for (const entry of entries) {
    if (entry.updated > latest) latest = entry.updated;
  }
  return latest || new Date(fallbackMs).toISOString();
}

const bookCountText = (count: number) =>
  count === 1 ? "1 book" : `${count} books`;

/**
 * OPDS 1.2 catalogue routes, mounted at `/opds` outside `/api/v1`.
 * Authenticated exclusively with HTTP Basic auth (email + app password).
 */
export function createOpdsRoutes(rateLimiter: BasicAuthRateLimiter) {
  const app = new Hono<AppEnv>();

  app.use("*", async (c, next) => {
    const env = c.env as Partial<HttpBindings> | undefined;
    const ip =
      extractClientAddress(
        c.req.raw.headers,
        env?.incoming?.socket.remoteAddress,
        c.var.config.trustProxy,
      ) ?? "unknown";
    const now = c.var.clock.now();
    const authHeader = c.req.header("authorization");
    const credentials = parseBasicAuth(authHeader);
    const email = credentials?.email ?? "";
    const status = rateLimiter.check(ip, email, now);
    if (status.limited) {
      c.header("retry-after", String(status.retryAfterSeconds));
      return c.text("Too many authentication attempts", 429);
    }

    if (!authHeader) {
      c.header("www-authenticate", 'Basic realm="Hootshelf"');
      return c.text("Authentication required", 401);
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
      return c.text("Invalid credentials", 401);
    }

    c.set("user", verified);
    await next();
  });

  app.get("/", (c) => {
    const nowIso = new Date(c.var.clock.now()).toISOString();
    const xml = serializeNavigationFeed({
      id: "urn:hootshelf:opds:root",
      title: "Hootshelf",
      updated: nowIso,
      selfHref: "/opds",
      entries: [
        {
          id: "urn:hootshelf:opds:recent",
          title: "Recently added",
          updated: nowIso,
          href: "/opds/recent",
          type: OPDS_ACQ_TYPE,
          content: "Recently added e-books",
        },
        {
          id: "urn:hootshelf:opds:authors",
          title: "Authors",
          updated: nowIso,
          href: "/opds/authors",
          type: OPDS_NAV_TYPE,
          content: "Browse e-books by author",
        },
        {
          id: "urn:hootshelf:opds:genres",
          title: "Genres",
          updated: nowIso,
          href: "/opds/genres",
          type: OPDS_NAV_TYPE,
          content: "Browse e-books by genre",
        },
        {
          id: "urn:hootshelf:opds:want-to-read",
          title: "My want-to-read",
          updated: nowIso,
          href: "/opds/want-to-read",
          type: OPDS_ACQ_TYPE,
          content: "E-books on your want-to-read list",
        },
      ],
    });
    return c.body(xml, 200, { "content-type": NAV_CONTENT_TYPE });
  });

  app.get("/opensearch.xml", (c) => {
    return c.body(serializeOpenSearch(), 200, {
      "content-type": OPENSEARCH_CONTENT_TYPE,
    });
  });

  app.get("/recent", (c) => {
    const cursor = c.req.query("cursor");
    const limitParam = c.req.query("limit");
    const limit = parseLimit(limitParam);
    const page = listRecentEbooks(c.var.db, { cursor, limit });
    const xml = serializeAcquisitionFeed({
      id: "urn:hootshelf:opds:recent",
      title: "Recently added",
      updated: feedUpdated(page.items, c.var.clock.now()),
      selfHref: buildHref("/opds/recent", { cursor, limit: limitParam }),
      nextHref: page.nextCursor
        ? buildHref("/opds/recent", {
            cursor: page.nextCursor,
            limit: limitParam,
          })
        : null,
      entries: page.items,
    });
    return c.body(xml, 200, { "content-type": ACQ_CONTENT_TYPE });
  });

  app.get("/authors", (c) => {
    const cursor = c.req.query("cursor");
    const limitParam = c.req.query("limit");
    const limit = parseLimit(limitParam);
    const page = listAuthorsWithEbooks(c.var.db, { cursor, limit });
    const entries = page.items.map((author) => ({
      id: `urn:hootshelf:opds:author:${encodeURIComponent(author.name)}`,
      title: author.name,
      updated: new Date(author.updatedAt).toISOString(),
      href: buildHref("/opds/authors/books", { name: author.name }),
      type: OPDS_ACQ_TYPE,
      content: bookCountText(author.count),
    }));
    const xml = serializeNavigationFeed({
      id: "urn:hootshelf:opds:authors",
      title: "Authors",
      updated: feedUpdated(entries, c.var.clock.now()),
      selfHref: buildHref("/opds/authors", { cursor, limit: limitParam }),
      nextHref: page.nextCursor
        ? buildHref("/opds/authors", {
            cursor: page.nextCursor,
            limit: limitParam,
          })
        : null,
      entries,
    });
    return c.body(xml, 200, { "content-type": NAV_CONTENT_TYPE });
  });

  app.get("/authors/books", (c) => {
    const name = c.req.query("name") ?? "";
    const cursor = c.req.query("cursor");
    const limitParam = c.req.query("limit");
    const limit = parseLimit(limitParam);
    const page = listEbooksByAuthor(c.var.db, name, { cursor, limit });
    const xml = serializeAcquisitionFeed({
      id: `urn:hootshelf:opds:author:${encodeURIComponent(name)}`,
      title: name || "Author",
      updated: feedUpdated(page.items, c.var.clock.now()),
      selfHref: buildHref("/opds/authors/books", {
        name,
        cursor,
        limit: limitParam,
      }),
      nextHref: page.nextCursor
        ? buildHref("/opds/authors/books", {
            name,
            cursor: page.nextCursor,
            limit: limitParam,
          })
        : null,
      entries: page.items,
    });
    return c.body(xml, 200, { "content-type": ACQ_CONTENT_TYPE });
  });

  app.get("/genres", (c) => {
    const genres = listGenresWithEbooks(c.var.db);
    const entries = genres.map((g) => ({
      id: `urn:hootshelf:opds:genre:${g.id}`,
      title: g.name,
      updated: new Date(g.updatedAt).toISOString(),
      href: `/opds/genres/${g.id}`,
      type: OPDS_ACQ_TYPE,
      content: bookCountText(g.count),
    }));
    const xml = serializeNavigationFeed({
      id: "urn:hootshelf:opds:genres",
      title: "Genres",
      updated: feedUpdated(entries, c.var.clock.now()),
      selfHref: "/opds/genres",
      entries,
    });
    return c.body(xml, 200, { "content-type": NAV_CONTENT_TYPE });
  });

  app.get("/genres/:genreId", (c) => {
    const genreId = c.req.param("genreId");
    const cursor = c.req.query("cursor");
    const limitParam = c.req.query("limit");
    const limit = parseLimit(limitParam);
    const result = listEbooksByGenre(c.var.db, genreId, { cursor, limit });
    const xml = serializeAcquisitionFeed({
      id: `urn:hootshelf:opds:genre:${result.genre.id}`,
      title: result.genre.name,
      updated: feedUpdated(result.items, c.var.clock.now()),
      selfHref: buildHref(`/opds/genres/${genreId}`, {
        cursor,
        limit: limitParam,
      }),
      nextHref: result.nextCursor
        ? buildHref(`/opds/genres/${genreId}`, {
            cursor: result.nextCursor,
            limit: limitParam,
          })
        : null,
      entries: result.items,
    });
    return c.body(xml, 200, { "content-type": ACQ_CONTENT_TYPE });
  });

  app.get("/want-to-read", (c) => {
    const cursor = c.req.query("cursor");
    const limitParam = c.req.query("limit");
    const limit = parseLimit(limitParam);
    const page = listWantToReadEbooks(c.var.db, c.var.user.id, {
      cursor,
      limit,
    });
    const xml = serializeAcquisitionFeed({
      id: `urn:hootshelf:opds:want-to-read:${c.var.user.id}`,
      title: "My want-to-read",
      updated: feedUpdated(page.items, c.var.clock.now()),
      selfHref: buildHref("/opds/want-to-read", { cursor, limit: limitParam }),
      nextHref: page.nextCursor
        ? buildHref("/opds/want-to-read", {
            cursor: page.nextCursor,
            limit: limitParam,
          })
        : null,
      entries: page.items,
    });
    return c.body(xml, 200, { "content-type": ACQ_CONTENT_TYPE });
  });

  app.get("/search", (c) => {
    const q = c.req.query("q") ?? "";
    const cursor = c.req.query("cursor");
    const limitParam = c.req.query("limit");
    const limit = parseLimit(limitParam);
    const page = searchEbooks(c.var.db, q, { cursor, limit });
    const xml = serializeAcquisitionFeed({
      id: `urn:hootshelf:opds:search:${encodeURIComponent(q)}`,
      title: q.trim() ? `Search: ${q.trim()}` : "Search",
      updated: feedUpdated(page.items, c.var.clock.now()),
      selfHref: buildHref("/opds/search", { q, cursor, limit: limitParam }),
      nextHref: page.nextCursor
        ? buildHref("/opds/search", {
            q,
            cursor: page.nextCursor,
            limit: limitParam,
          })
        : null,
      entries: page.items,
    });
    return c.body(xml, 200, { "content-type": ACQ_CONTENT_TYPE });
  });

  return app;
}
