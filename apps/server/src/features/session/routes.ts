import type { HttpBindings } from "@hono/node-server";
import { createRoute, z } from "@hono/zod-openapi";
import { errors, json } from "../../api/openapi.ts";
import { createPublicRouter, createRouter } from "../../api/router.ts";
import { apiKeysRoutes } from "../api-keys/routes.ts";
import { appPasswordsRoutes } from "../app-passwords/routes.ts";
import { LanguageChoice, LanguageCode } from "../users/language.ts";
import { listPhones } from "./phones.ts";
import {
  changeAccountPassword,
  signInWithEmail,
  signOutSession,
  toSessionUser,
  updateAccountLanguage,
  updateAccountName,
} from "./service.ts";

const SessionUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: z.enum(["admin", "member"]),
  language: LanguageCode,
});

/** Public sign-in route, mounted before `requireUser`. */
export const publicSessionRoutes = createPublicRouter().openapi(
  createRoute({
    method: "post",
    path: "/session",
    tags: ["Session"],
    summary: "Sign in with email and password",
    description:
      "Signs in and sets a session cookie for browser clients. Pass `token: true` to receive a bearer token in the body instead of a cookie. Answers 401 `invalid_credentials` when the email or password is wrong, and 429 `too_many_requests` when rate-limited.",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              email: z.string().trim().min(1),
              password: z.string().min(1),
              token: z.boolean().optional(),
            }),
          },
        },
      },
    },
    responses: {
      200: json(
        z.object({
          user: SessionUserSchema,
          token: z.string().optional(),
        }),
        "Signed in",
      ),
      ...errors,
    },
  }),
  async (c) => {
    const input = c.req.valid("json");
    const env = c.env as Partial<HttpBindings> | undefined;
    const result = await signInWithEmail(
      c.var.auth,
      c.req.raw,
      env?.incoming?.socket.remoteAddress,
      c.var.config.trustProxy,
      input,
    );
    for (const cookie of result.cookies) {
      c.header("set-cookie", cookie, { append: true });
    }
    return c.json(
      result.token
        ? { user: result.user, token: result.token }
        : { user: result.user },
      200,
    );
  },
);

/** Authenticated session routes, mounted at `/session`. */
export const sessionRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      tags: ["Session"],
      summary: "Get the signed-in user",
      responses: {
        200: json(z.object({ user: SessionUserSchema }), "Current session"),
        ...errors,
      },
    }),
    (c) => c.json({ user: toSessionUser(c.var.user) }, 200),
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/",
      tags: ["Session"],
      summary: "Sign out",
      responses: {
        204: { description: "Signed out" },
        ...errors,
      },
    }),
    async (c) => {
      const cookies = await signOutSession(c.var.auth, c.req.raw.headers);
      for (const cookie of cookies) {
        c.header("set-cookie", cookie, { append: true });
      }
      return c.body(null, 204);
    },
  );

/** Authenticated account routes, mounted at `/account`. */
export const accountRoutes = createRouter()
  .openapi(
    createRoute({
      method: "patch",
      path: "/",
      tags: ["Account"],
      summary: "Update the signed-in user's name",
      description: "403 `demo_locked` for demo accounts.",
      request: {
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({
                name: z.string().trim().min(1).max(100),
              }),
            },
          },
        },
      },
      responses: {
        200: json(z.object({ user: SessionUserSchema }), "Account updated"),
        ...errors,
      },
    }),
    async (c) => {
      const { name } = c.req.valid("json");
      const user = await updateAccountName(
        c.var.auth,
        c.req.raw.headers,
        toSessionUser(c.var.user),
        c.var.config.demo,
        name,
      );
      return c.json({ user }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "put",
      path: "/language",
      tags: ["Account"],
      summary: "Set the signed-in user's language of the web app",
      description: "403 `demo_locked` for demo accounts.",
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: LanguageChoice } },
        },
      },
      responses: {
        200: json(z.object({ user: SessionUserSchema }), "Account updated"),
        ...errors,
      },
    }),
    (c) => {
      const user = updateAccountLanguage(
        c.var.db,
        c.var.clock,
        toSessionUser(c.var.user),
        c.var.config.demo,
        c.req.valid("json").language,
      );
      return c.json({ user }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "put",
      path: "/password",
      tags: ["Account"],
      summary: "Change the signed-in user's password",
      description:
        "Changes the password and revokes other sessions; with `revokeKeys` it also deletes the user's API keys and app passwords. Pass `token: true` to receive a fresh bearer token in the body instead of a cookie. Answers 400 `wrong_password` when `currentPassword` is wrong, 400 `password_too_short` when `newPassword` is shorter than 8 characters, and 403 `demo_locked` for demo accounts.",
      request: {
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({
                currentPassword: z.string().min(1),
                newPassword: z.string().min(1).max(128),
                token: z.boolean().optional(),
                revokeKeys: z.boolean().optional(),
              }),
            },
          },
        },
      },
      responses: {
        200: json(
          z.object({ token: z.string().optional() }),
          "Password changed",
        ),
        ...errors,
      },
    }),
    async (c) => {
      const input = c.req.valid("json");
      const result = await changeAccountPassword(
        c.var.db,
        c.var.auth,
        c.req.raw.headers,
        toSessionUser(c.var.user),
        c.var.config.demo,
        input,
      );
      for (const cookie of result.cookies) {
        c.header("set-cookie", cookie, { append: true });
      }
      return c.json(result.token ? { token: result.token } : {}, 200);
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/phones",
      tags: ["Account"],
      summary: "List the phone apps signed in as the user",
      description:
        "The sessions that were made with `token: true`, newest first. Times are when the app signed in and when its session was last extended, at most once a day.",
      responses: {
        200: json(
          z.object({
            items: z.array(
              z.object({
                id: z.string(),
                signedInAt: z.number().int(),
                lastSeenAt: z.number().int(),
              }),
            ),
          }),
          "The signed-in phone apps",
        ),
        ...errors,
      },
    }),
    (c) =>
      c.json({ items: listPhones(c.var.db, c.var.clock, c.var.user.id) }, 200),
  )
  .route("/app-passwords", appPasswordsRoutes)
  .route("/api-keys", apiKeysRoutes);
