import { createRoute, z } from "@hono/zod-openapi";
import { ApiError } from "../../api/errors.ts";
import { errors, json } from "../../api/openapi.ts";
import { createPublicRouter } from "../../api/router.ts";
import { version } from "../../config.ts";
import { demoAccounts, demoPassword } from "../demo/accounts.ts";
import { syncFormats } from "../sync/service.ts";
import { LanguageCode } from "../users/language.ts";
import { NewUser } from "../users/routes.ts";
import { countUsers, createUser } from "../users/service.ts";
import { linksEnabled } from "../wishlist/links.ts";

const setupDone = () =>
  new ApiError(409, "setup_done", "Setup is already complete");

export function createInstanceRoutes() {
  // Serialises setup requests so two visitors cannot both become admin.
  let setupRunning = false;

  return createPublicRouter()
    .openapi(
      createRoute({
        method: "get",
        path: "/health",
        tags: ["Instance"],
        summary: "Health check",
        responses: {
          200: json(
            z.object({ status: z.literal("ok"), version: z.string() }),
            "The server is up and the database is reachable",
          ),
          503: json(
            z.object({ status: z.literal("error") }),
            "The database is not reachable",
          ),
        },
      }),
      (c) => {
        try {
          c.var.db.$client.prepare("select 1").get();
        } catch {
          return c.json({ status: "error" as const }, 503);
        }
        return c.json({ status: "ok" as const, version }, 200);
      },
    )
    .openapi(
      createRoute({
        method: "get",
        path: "/instance",
        tags: ["Instance"],
        summary: "Instance information",
        responses: {
          200: json(
            z.object({
              setupRequired: z.boolean(),
              version: z.string(),
              serverTime: z.number().int().openapi({
                description:
                  "The server's current time in milliseconds since the Unix epoch",
              }),
              syncFormats: z.array(z.number().int()).openapi({
                description: "The formats `POST /sync/pull` supports",
              }),
              capabilities: z
                .object({
                  buyLink: z.boolean().openapi({
                    description:
                      "Whether the apps show a buy link on wishlist books; `BUY_LINK=off` turns it off",
                  }),
                  wishlistSharing: z.boolean().openapi({
                    description:
                      "Wishlists can be shared and their books marked as taken",
                  }),
                  wishlistLinks: z.boolean().openapi({
                    description:
                      "People without an account may open wishlists by link; an admin can turn this off",
                  }),
                  marks: z.boolean().openapi({
                    description:
                      "Whether the server keeps bookmarks (`/marks`); absent on older servers",
                  }),
                  highlights: z.boolean().openapi({
                    description:
                      "Whether marks can be highlights, and be shared; absent on older servers",
                  }),
                  playerSettings: z.boolean().openapi({
                    description:
                      "Whether the server keeps the player's settings (`/account/player-settings`); absent on older servers",
                  }),
                  transcripts: z.boolean().openapi({
                    description:
                      "Whether the server keeps transcripts of audiobooks (`/files/{fileId}/transcript`); absent on older servers",
                  }),
                  readFormat: z.boolean().openapi({
                    description:
                      "Whether a read has a format (`print`, `ebook`, `audiobook`) that `/reading/books/{bookId}/review` takes; absent on older servers",
                  }),
                  revokeKeys: z.boolean().openapi({
                    description:
                      "Whether setting a password takes `revokeKeys`; absent on older servers",
                  }),
                  coversByTitle: z.boolean().openapi({
                    description:
                      "Whether `/metadata/covers` takes a title without ISBNs; absent on older servers",
                  }),
                  reopenKeepsReview: z.boolean().openapi({
                    description:
                      "Whether `/reading/books/{bookId}/reopen` with `reading` keeps the rating and the note; absent on older servers, which forget them",
                  }),
                  wantOrder: z.boolean().openapi({
                    description:
                      "Whether a wanted book can be given a place (`/reading/books/{bookId}/want-place`); absent on older servers",
                  }),
                  compareDetails: z.boolean().openapi({
                    description:
                      "Whether `POST /books/{id}/compare` says how a book differs from the catalogues; absent on older servers",
                  }),
                })
                .openapi({
                  description: "Features this server supports and has enabled",
                }),
              demo: z
                .object({
                  password: z.string(),
                  accounts: z.array(
                    z.object({
                      name: z.string(),
                      email: z.string(),
                      role: z.enum(["admin", "member"]),
                      language: LanguageCode,
                    }),
                  ),
                })
                .optional()
                .openapi({
                  description:
                    "The demo accounts to offer on the sign-in screen; present only in demo mode",
                }),
            }),
            "Whether the first admin still has to be created",
          ),
        },
      }),
      (c) =>
        c.json(
          {
            setupRequired: countUsers(c.var.db) === 0,
            version,
            serverTime: c.var.clock.now(),
            syncFormats,
            capabilities: {
              buyLink: c.var.config.buyLink,
              wishlistSharing: true,
              wishlistLinks: linksEnabled(c.var.db, c.var.config.demo),
              marks: true,
              highlights: true,
              playerSettings: true,
              transcripts: true,
              readFormat: true,
              revokeKeys: true,
              coversByTitle: true,
              reopenKeepsReview: true,
              wantOrder: true,
              compareDetails: true,
            },
            ...(c.var.config.demo && {
              demo: {
                password: demoPassword,
                accounts: demoAccounts.map(
                  ({ name, email, role, language }) => ({
                    name,
                    email,
                    role,
                    language,
                  }),
                ),
              },
            }),
          },
          200,
        ),
    )
    .openapi(
      createRoute({
        method: "post",
        path: "/setup",
        tags: ["Instance"],
        summary: "Create the first admin and sign in",
        description:
          "Works only while no user exists, 409 `setup_done` after that. A password shorter than 8 characters gives 400 `password_too_short`. Sets the session cookie and returns a bearer token in the `set-auth-token` header.",
        request: {
          body: {
            required: true,
            content: { "application/json": { schema: NewUser } },
          },
        },
        responses: {
          201: json(z.object({ id: z.string() }), "The admin was created"),
          ...errors,
        },
      }),
      async (c) => {
        const input = c.req.valid("json");
        if (setupRunning) throw setupDone();
        setupRunning = true;
        try {
          if (countUsers(c.var.db) > 0) throw setupDone();
          const admin = await createUser(c.var.auth, {
            ...input,
            role: "admin",
          });
          const { headers } = await c.var.auth.api.signInEmail({
            body: { email: input.email, password: input.password },
            returnHeaders: true,
          });
          for (const cookie of headers.getSetCookie()) {
            c.header("set-cookie", cookie, { append: true });
          }
          c.header("set-auth-token", headers.get("set-auth-token") ?? "");
          return c.json({ id: admin.id }, 201);
        } finally {
          setupRunning = false;
        }
      },
    );
}
