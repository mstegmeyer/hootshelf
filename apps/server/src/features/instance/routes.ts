import { createRoute, z } from "@hono/zod-openapi";
import { ApiError } from "../../api/errors.ts";
import { errors, json } from "../../api/openapi.ts";
import { createPublicRouter } from "../../api/router.ts";
import { version } from "../../config.ts";
import { demoAccounts, demoPassword } from "../demo/accounts.ts";
import { syncFormats } from "../sync/service.ts";
import { NewUser } from "../users/routes.ts";
import { countUsers, createUser } from "../users/service.ts";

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
              buyLink: z.boolean().openapi({
                description:
                  "Whether the apps show a buy link on wishlist books; `BUY_LINK=off` turns it off",
              }),
              capabilities: z
                .object({
                  buyLink: z.boolean().openapi({
                    description:
                      "Whether the apps show a buy link on wishlist books; `BUY_LINK=off` turns it off",
                  }),
                  audiobooks: z.boolean().openapi({
                    description:
                      "Whether the server supports audiobook files and tracks",
                  }),
                  fileHashes: z.boolean().openapi({
                    description:
                      "Whether `POST /sync/pull` includes content SHA-256 hashes for files and tracks",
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
            buyLink: c.var.config.buyLink,
            capabilities: {
              buyLink: c.var.config.buyLink,
              audiobooks: true,
              fileHashes: true,
            },
            ...(c.var.config.demo && {
              demo: {
                password: demoPassword,
                accounts: demoAccounts.map(({ name, email, role }) => ({
                  name,
                  email,
                  role,
                })),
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
          "Works only while no user exists, 409 `setup_done` after that. Sets the session cookie and returns a bearer token in the `set-auth-token` header.",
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
