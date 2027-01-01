import { createRoute, z } from "@hono/zod-openapi";
import { ApiError } from "../../api/errors.ts";
import { requireAdmin } from "../../api/guards.ts";
import { errors, json } from "../../api/openapi.ts";
import { PaginationQuery, page } from "../../api/pagination.ts";
import { createRouter } from "../../api/router.ts";
import { roles } from "../../auth.ts";
import {
  defaultLanguage,
  LanguageChoice,
  LanguageCode,
  setDefaultLanguage,
} from "./language.ts";
import {
  createUser,
  listUsers,
  removeUser,
  setPassword,
  setRole,
} from "./service.ts";

const User = z
  .object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    role: z.enum(roles),
    createdAt: z.number().int(),
  })
  .openapi("User");

/**
 * A password a person set. `.min(8)` is what the OpenAPI schema shows; the
 * refinement names the rule, so that a short one answers 400
 * `password_too_short` like the account's own password change.
 */
export const Password = z
  .string()
  .min(8)
  .max(128)
  .refine((value) => value.length >= 8, {
    message: "Password is too short",
    params: { code: "password_too_short" },
  });

export const NewUser = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.email(),
  password: Password,
});

const UserParams = z.object({ id: z.string() });

const router = createRouter();
router.use(requireAdmin);

export const usersRoutes = router
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      tags: ["Users"],
      summary: "List users",
      request: { query: PaginationQuery },
      responses: { 200: json(page(User), "A page of users"), ...errors },
    }),
    (c) => c.json(listUsers(c.var.db, c.req.valid("query")), 200),
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/",
      tags: ["Users"],
      summary: "Create a member",
      description:
        "An email another user has gives 409 `email_taken`, a password shorter than 8 characters 400 `password_too_short`.",
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: NewUser } },
        },
      },
      responses: { 201: json(User, "The new user"), ...errors },
    }),
    async (c) => {
      const input = {
        ...c.req.valid("json"),
        role: "member" as const,
        language: defaultLanguage(c.var.db),
      };
      return c.json(
        await createUser(c.var.auth, input, c.req.raw.headers),
        201,
      );
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/default-language",
      tags: ["Users"],
      summary: "Get the language new users start with",
      responses: {
        200: json(z.object({ language: LanguageCode }), "The language"),
        ...errors,
      },
    }),
    (c) => c.json({ language: defaultLanguage(c.var.db) }, 200),
  )
  .openapi(
    createRoute({
      method: "put",
      path: "/default-language",
      tags: ["Users"],
      summary: "Set the language new users start with",
      description:
        "Existing users keep theirs. 403 `demo_locked` in demo mode.",
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: LanguageChoice } },
        },
      },
      responses: { 204: { description: "Set" }, ...errors },
    }),
    (c) => {
      if (c.var.config.demo) {
        throw new ApiError(403, "demo_locked", "Cannot be changed in the demo");
      }
      setDefaultLanguage(c.var.db, c.req.valid("json").language);
      return c.body(null, 204);
    },
  )
  .openapi(
    createRoute({
      method: "put",
      path: "/{id}/password",
      tags: ["Users"],
      summary: "Reset a user's password",
      description:
        "Also ends all of the user's sessions, and with `revokeKeys` deletes their API keys and app passwords. A password shorter than 8 characters gives 400 `password_too_short`, one's own account 409 `own_account`: `PUT /account/password` changes that and asks for the current password.",
      request: {
        params: UserParams,
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({
                password: Password,
                revokeKeys: z.boolean().optional(),
              }),
            },
          },
        },
      },
      responses: { 204: { description: "Password changed" }, ...errors },
    }),
    async (c) => {
      const { id } = c.req.valid("param");
      const { password, revokeKeys } = c.req.valid("json");
      await setPassword(
        c.var.db,
        c.var.auth,
        c.req.raw.headers,
        c.var.user.id,
        id,
        password,
        c.var.config.demo,
        revokeKeys,
      );
      return c.body(null, 204);
    },
  )
  .openapi(
    createRoute({
      method: "put",
      path: "/{id}/role",
      tags: ["Users"],
      summary: "Change a user's role",
      description: "The last admin cannot be made a member: 409 `last_admin`.",
      request: {
        params: UserParams,
        body: {
          required: true,
          content: {
            "application/json": { schema: z.object({ role: z.enum(roles) }) },
          },
        },
      },
      responses: { 200: json(User, "The updated user"), ...errors },
    }),
    (c) => {
      const { id } = c.req.valid("param");
      const { role } = c.req.valid("json");
      return c.json(
        setRole(c.var.db, c.var.clock, id, role, c.var.config.demo),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/{id}",
      tags: ["Users"],
      summary: "Remove a user",
      description:
        "Deletes the user's reading history; the books and copies they added stay. Admins cannot remove themselves (409 `own_account`) or the last admin (409 `last_admin`).",
      request: { params: UserParams },
      responses: { 204: { description: "User removed" }, ...errors },
    }),
    async (c) => {
      const { id } = c.req.valid("param");
      await removeUser(
        c.var.db,
        c.var.paths,
        c.var.clock,
        c.var.user.id,
        id,
        c.var.config.demo,
      );
      return c.body(null, 204);
    },
  );
