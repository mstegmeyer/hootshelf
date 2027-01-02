import { createRoute, z } from "@hono/zod-openapi";
import { coverUrls } from "@hootshelf/queries";
import { ne } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import { requireAdmin } from "../../api/guards.ts";
import { errors, json } from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import type { Config } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { reading } from "../../db/schema.ts";
import {
  createLink,
  linksEnabled,
  linkToken,
  removeLink,
  setLinksEnabled,
} from "./links.ts";
import { markStates, putMark, removeMark } from "./marks.ts";
import { MarkBody, MarkState, UndoQuery, WishId } from "./schemas.ts";
import { findWish, listWishes } from "./wishes.ts";

const HouseholdWishlists = z
  .object({
    items: z.array(
      z.object({
        user: z.object({ id: z.string(), name: z.string() }),
        wishes: z.array(
          z.object({
            id: z.string(),
            book: z.object({
              id: z.string(),
              title: z.string(),
              authors: z.array(z.string()),
              thumbnailUrl: z.string().nullable(),
            }),
            isbn: z.string().nullable(),
            mark: MarkState,
          }),
        ),
      }),
    ),
  })
  .openapi("HouseholdWishlists");

const Link = z.object({
  token: z.string().nullable().openapi({
    description: "Of the link at `/wish/{token}`; null while there is none",
  }),
});

const WishParams = z.object({ id: WishId });

function requireLinks(db: Db, config: Config) {
  if (!linksEnabled(db, config.demo)) {
    throw new ApiError(403, "wishlist_links_off", "Wishlist links are off");
  }
}

/** One's own wish: 403 `forbidden`, whether it is taken or not. */
function othersWish(
  db: Parameters<typeof findWish>[0],
  wishId: string,
  userId: string,
) {
  if (findWish(db, wishId).userId === userId) {
    throw new ApiError(403, "forbidden", "This is your own wishlist");
  }
}

/** Mounted at `/reading`. */
export const wishlistRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/wishlist-link",
      tags: ["Wishlist"],
      summary: "Get the link to one's wishlist",
      description:
        "403 `wishlist_links_off` while an admin has turned links off.",
      responses: { 200: json(Link, "The link"), ...errors },
    }),
    (c) => {
      requireLinks(c.var.db, c.var.config);
      return c.json({ token: linkToken(c.var.db, c.var.user.id) }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/wishlist-link",
      tags: ["Wishlist"],
      summary: "Create a link to one's wishlist",
      description:
        "A new link ends the old one. Taken books stay taken. 403 `wishlist_links_off` while an admin has turned links off.",
      responses: { 201: json(Link, "The new link"), ...errors },
    }),
    (c) => {
      requireLinks(c.var.db, c.var.config);
      const token = createLink(c.var.db, c.var.clock, c.var.user.id);
      return c.json({ token }, 201);
    },
  )
  .openapi(
    createRoute({
      method: "put",
      path: "/wishlist-link/setting",
      tags: ["Wishlist"],
      summary: "Let people without an account open wishlists, or not",
      description:
        "Admins only; on until somebody turns it off. Off, every link answers like an unknown one; links and marks are kept. 403 `demo_locked` in demo mode.",
      middleware: requireAdmin,
      request: {
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({ enabled: z.boolean() }),
            },
          },
        },
      },
      responses: { 204: { description: "Set" }, ...errors },
    }),
    (c) => {
      if (c.var.config.demo) {
        throw new ApiError(403, "demo_locked", "Cannot be changed in the demo");
      }
      setLinksEnabled(c.var.db, c.req.valid("json").enabled);
      return c.body(null, 204);
    },
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/wishlist-link",
      tags: ["Wishlist"],
      summary: "Switch off the link to one's wishlist",
      responses: { 204: { description: "Switched off" }, ...errors },
    }),
    (c) => {
      removeLink(c.var.db, c.var.user.id);
      return c.body(null, 204);
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/household/wishlists",
      tags: ["Wishlist"],
      summary: "List the other members' wishlists",
      description:
        "Members with an empty wishlist are left out, and so is one's own list: nobody learns what is taken of theirs.",
      responses: { 200: json(HouseholdWishlists, "The lists"), ...errors },
    }),
    (c) => {
      const userId = c.var.user.id;
      const { buyLink } = c.var.config;
      const wishes = listWishes(c.var.db, ne(reading.userId, userId));
      const stateOf = markStates(
        c.var.db,
        wishes.map((wish) => wish.id),
        { memberId: userId, markIds: [] },
      );
      const members = Map.groupBy(wishes, (wish) => wish.userId);
      return c.json(
        {
          items: [...members].map(([id, theirs]) => ({
            user: { id, name: theirs[0]?.userName ?? "" },
            wishes: theirs.map((wish) => ({
              id: wish.id,
              book: {
                id: wish.bookId,
                title: wish.title,
                authors: wish.authors,
                thumbnailUrl: coverUrls(
                  wish.bookId,
                  wish.coverPath,
                  wish.coverTone,
                ).thumbnailUrl,
              },
              isbn: buyLink ? wish.isbn : null,
              mark: stateOf(wish.id),
            })),
          })),
        },
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "put",
      path: "/wishes/{id}/mark",
      tags: ["Wishlist"],
      summary: "Say that you are going to give a member's wish",
      description:
        "409 `already_taken` when somebody else marked it, 403 `forbidden` for one's own wish.",
      request: {
        params: WishParams,
        body: {
          required: true,
          content: { "application/json": { schema: MarkBody } },
        },
      },
      responses: { 204: { description: "Marked" }, ...errors },
    }),
    (c) => {
      const { id } = c.req.valid("param");
      othersWish(c.var.db, id, c.var.user.id);
      const { markId } = c.req.valid("json");
      putMark(c.var.db, c.var.clock, id, markId, c.var.user.id);
      return c.body(null, 204);
    },
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/wishes/{id}/mark",
      tags: ["Wishlist"],
      summary: "Make a member's wish available again",
      request: { params: WishParams, query: UndoQuery },
      responses: { 204: { description: "The book is free" }, ...errors },
    }),
    (c) => {
      const { id } = c.req.valid("param");
      othersWish(c.var.db, id, c.var.user.id);
      removeMark(
        c.var.db,
        id,
        c.req.valid("query").undo === "true"
          ? { memberId: c.var.user.id, markIds: [] }
          : undefined,
      );
      return c.body(null, 204);
    },
  );
