import type { HttpBindings } from "@hono/node-server";
import { createRoute, z } from "@hono/zod-openapi";
import { coverColorCount, coverColorIndex } from "@hootshelf/core";
import { eq } from "drizzle-orm";
import type { Context } from "hono";
import { ApiError } from "../../api/errors.ts";
import { binary, ErrorSchema, errors, json } from "../../api/openapi.ts";
import { createPublicRouter, type PublicEnv } from "../../api/router.ts";
import { createSlidingWindow } from "../../api/sliding-window.ts";
import { extractClientAddress } from "../../auth.ts";
import { reading } from "../../db/schema.ts";
import { readCover } from "../books/covers.ts";
import { linkOwner, linksEnabled } from "./links.ts";
import { markStates, putMark, removeMark } from "./marks.ts";
import { MarkBody, MarkState, UndoQuery, WishId } from "./schemas.ts";
import { findWish, listWishes } from "./wishes.ts";

export const wishlistLimits = {
  /** Unknown links one address may try per window; valid ones are never held up. */
  unknownLinks: 10,
  /** Marks and unmarks of one address per window. */
  writes: 60,
  windowMs: 60_000,
};

const Token = z.string().openapi({ description: "The link's secret" });
const LinkParams = z.object({ token: Token });
const WishParams = z.object({ token: Token, id: WishId });

const Marks = z.object({
  "x-wish-marks": z.string().optional().openapi({
    description:
      "The visitor's own mark ids, comma-separated, so that they read as `mine`",
  }),
});

const PublicWishlist = z
  .object({
    name: z.string().openapi({ description: "Whose wishlist it is" }),
    own: z.boolean().openapi({
      description:
        "The signed-in visitor is that person: no item says whether it is taken",
    }),
    buyLink: z.boolean(),
    items: z.array(
      z.object({
        id: z.string(),
        title: z.string(),
        authors: z.array(z.string()),
        coverUrl: z.string().nullable(),
        coverColorIndex: z.number().int().openapi({
          description: "The cloth colour of a book without a cover",
        }),
        isbn: z.string().nullable().openapi({
          description: "For the buy link; null when the server shows none",
        }),
        mark: MarkState.optional(),
      }),
    ),
  })
  .openapi("PublicWishlist");

const limitErrors = {
  429: json(ErrorSchema, "Too many requests"),
} as const;

const markIdsOf = (header: string | undefined) => header?.split(",") ?? [];

export function createPublicWishlistRoutes() {
  const window = createSlidingWindow(wishlistLimits.windowMs);

  function limit(c: Context<PublicEnv>, kind: string, ceiling: number) {
    const env = c.env as Partial<HttpBindings> | undefined;
    const address =
      extractClientAddress(
        c.req.raw.headers,
        env?.incoming?.socket.remoteAddress,
        c.var.config.trustProxy,
      ) ?? "unknown";
    const key = `${kind}\0${address}`;
    const now = c.var.clock.now();
    const wait = window.wait(key, ceiling, now);
    if (wait !== null) {
      c.header("retry-after", String(wait));
      throw new ApiError(429, "too_many_requests", "Too many requests");
    }
    window.record(now, key);
  }

  function ownerOf(c: Context<PublicEnv>, token: string) {
    // A link that is turned off answers as one that never existed.
    const owner = linksEnabled(c.var.db, c.var.config.demo)
      ? linkOwner(c.var.db, token)
      : undefined;
    if (!owner) {
      limit(c, "unknown", wishlistLimits.unknownLinks);
      throw new ApiError(404, "not_found", "No such wishlist");
    }
    return owner;
  }

  const visitorId = async (c: Context<PublicEnv>) =>
    (await c.var.auth.api.getSession({ headers: c.req.raw.headers }))?.user
      .id ?? null;

  /** The wish a visitor may change: on the link's list, and not their own. */
  async function toMark(c: Context<PublicEnv>, token: string, wishId: string) {
    const owner = ownerOf(c, token);
    const memberId = await visitorId(c);
    // Before anything about the wish or the limit, which would tell the
    // wisher more for a taken book than for a free one.
    if (memberId === owner.id) {
      throw new ApiError(403, "forbidden", "This is your own wishlist");
    }
    limit(c, "write", wishlistLimits.writes);
    if (findWish(c.var.db, wishId).userId !== owner.id) {
      throw new ApiError(404, "not_found", "Not on this wishlist");
    }
    return memberId;
  }

  return createPublicRouter()
    .openapi(
      createRoute({
        method: "get",
        path: "/wishlist/{token}",
        tags: ["Wishlist"],
        summary: "Show a shared wishlist",
        description:
          "Needs no sign-in. A wrong or switched-off link gives 404 `not_found`, and too many of those from one address 429 `too_many_requests`.",
        request: { params: LinkParams, headers: Marks },
        responses: {
          200: json(PublicWishlist, "The wishlist"),
          ...errors,
          ...limitErrors,
        },
      }),
      async (c) => {
        const { token } = c.req.valid("param");
        const owner = ownerOf(c, token);
        const memberId = await visitorId(c);
        const own = memberId === owner.id;
        const { buyLink } = c.var.config;
        const wishes = listWishes(c.var.db, eq(reading.userId, owner.id));
        const stateOf = own
          ? null
          : markStates(
              c.var.db,
              wishes.map((wish) => wish.id),
              {
                memberId,
                markIds: markIdsOf(c.req.valid("header")["x-wish-marks"]),
              },
            );
        return c.json(
          {
            name: owner.name,
            own,
            buyLink,
            items: wishes.map((wish) => ({
              id: wish.id,
              title: wish.title,
              authors: wish.authors,
              coverUrl: wish.coverPath
                ? `/api/v1/wishlist/${token}/books/${wish.id}/cover?v=${wish.coverPath}`
                : null,
              coverColorIndex: coverColorIndex(wish.bookId, coverColorCount),
              isbn: buyLink ? wish.isbn : null,
              ...(stateOf && { mark: stateOf(wish.id) }),
            })),
          },
          200,
        );
      },
    )
    .openapi(
      createRoute({
        method: "get",
        path: "/wishlist/{token}/books/{id}/cover",
        tags: ["Wishlist"],
        summary: "Get the small cover of a book on a shared wishlist",
        request: { params: WishParams },
        responses: {
          200: binary("The cover", ["image/jpeg"]),
          ...errors,
          ...limitErrors,
        },
      }),
      async (c) => {
        const { token, id } = c.req.valid("param");
        const owner = ownerOf(c, token);
        const wish = findWish(c.var.db, id);
        if (wish.userId !== owner.id) {
          throw new ApiError(404, "not_found", "Not on this wishlist");
        }
        const { image } = await readCover(
          c.var.db,
          c.var.paths,
          wish.bookId,
          "thumb",
        );
        return c.body(new Uint8Array(image), 200, {
          "content-type": "image/jpeg",
          "cache-control": "private, max-age=86400",
        });
      },
    )
    .openapi(
      createRoute({
        method: "put",
        path: "/wishlist/{token}/books/{id}/mark",
        tags: ["Wishlist"],
        summary: "Say that you are going to give a book",
        description:
          "Needs no sign-in, and keeps no name; a signed-in member is remembered. 409 `already_taken` when somebody else marked it, 403 `forbidden` for one's own wishlist.",
        request: {
          params: WishParams,
          body: {
            required: true,
            content: { "application/json": { schema: MarkBody } },
          },
        },
        responses: {
          204: { description: "Marked" },
          ...errors,
          ...limitErrors,
        },
      }),
      async (c) => {
        const { token, id } = c.req.valid("param");
        const memberId = await toMark(c, token, id);
        const { markId } = c.req.valid("json");
        putMark(c.var.db, c.var.clock, id, markId, memberId);
        return c.body(null, 204);
      },
    )
    .openapi(
      createRoute({
        method: "delete",
        path: "/wishlist/{token}/books/{id}/mark",
        tags: ["Wishlist"],
        summary: "Make a book available again",
        description:
          "Anybody with the link may free any book, except its wisher: 403 `forbidden`.",
        request: { params: WishParams, query: UndoQuery, headers: Marks },
        responses: {
          204: { description: "The book is free" },
          ...errors,
          ...limitErrors,
        },
      }),
      async (c) => {
        const { token, id } = c.req.valid("param");
        const memberId = await toMark(c, token, id);
        removeMark(
          c.var.db,
          id,
          c.req.valid("query").undo === "true"
            ? {
                memberId,
                markIds: markIdsOf(c.req.valid("header")["x-wish-marks"]),
              }
            : undefined,
        );
        return c.body(null, 204);
      },
    );
}
