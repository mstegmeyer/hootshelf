import { createRoute, z } from "@hono/zod-openapi";
import { errors, json } from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import { toSessionUser } from "../session/service.ts";
import {
  createAppPassword,
  listAppPasswords,
  revokeAppPassword,
} from "./service.ts";

const AppPassword = z
  .object({
    id: z.string(),
    name: z.string(),
    createdAt: z.number().int(),
    lastUsedAt: z.number().int().nullable(),
    syncs: z.boolean(),
    unknownBookAt: z.number().int().nullable(),
  })
  .openapi("AppPassword");

/** App password management routes, mounted at `/account/app-passwords`. */
export const appPasswordsRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      tags: ["Account"],
      summary: "List the signed-in user's app passwords",
      responses: {
        200: json(
          z.object({ items: z.array(AppPassword) }),
          "The user's app passwords",
        ),
        ...errors,
      },
    }),
    (c) => c.json({ items: listAppPasswords(c.var.db, c.var.user.id) }, 200),
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/",
      tags: ["Account"],
      summary: "Create an app password for e-readers",
      description:
        "Returns the secret once; it cannot be retrieved again. Answers 403 `demo_locked` for demo accounts.",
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
        201: json(
          z.object({
            appPassword: AppPassword,
            secret: z.string(),
          }),
          "App password created",
        ),
        ...errors,
      },
    }),
    (c) => {
      const { name } = c.req.valid("json");
      const created = createAppPassword(
        c.var.db,
        c.var.clock,
        toSessionUser(c.var.user),
        c.var.config.demo,
        name,
      );
      return c.json(created, 201);
    },
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/{id}",
      tags: ["Account"],
      summary: "Revoke an app password",
      description: "Answers 403 `demo_locked` for demo accounts.",
      request: {
        params: z.object({ id: z.string() }),
      },
      responses: {
        204: { description: "App password revoked" },
        ...errors,
      },
    }),
    (c) => {
      revokeAppPassword(
        c.var.db,
        toSessionUser(c.var.user),
        c.var.config.demo,
        c.req.valid("param").id,
      );
      return c.body(null, 204);
    },
  );
