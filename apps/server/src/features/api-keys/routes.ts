import { createRoute, z } from "@hono/zod-openapi";
import { errors, json } from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import { keyAccesses } from "../../db/schema.ts";
import { toSessionUser } from "../session/service.ts";
import { createApiKey, listApiKeys, revokeApiKey } from "./service.ts";

const ApiKey = z
  .object({
    id: z.string(),
    name: z.string(),
    access: z.enum(keyAccesses),
    createdAt: z.number().int(),
    lastUsedAt: z.number().int().nullable(),
  })
  .openapi("ApiKey");

/** API key management routes, mounted at `/account/api-keys`. */
export const apiKeysRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      tags: ["Account"],
      summary: "List the signed-in user's API keys",
      responses: {
        200: json(z.object({ items: z.array(ApiKey) }), "The user's API keys"),
        ...errors,
      },
    }),
    (c) => c.json({ items: listApiKeys(c.var.db, c.var.user.id) }, 200),
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/",
      tags: ["Account"],
      summary: "Create an API key for agents and scripts",
      description:
        "Returns the secret once; it cannot be retrieved again. Answers 403 `demo_locked` for demo accounts.",
      request: {
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({
                name: z.string().trim().min(1).max(100),
                access: z.enum(keyAccesses),
              }),
            },
          },
        },
      },
      responses: {
        201: json(
          z.object({ apiKey: ApiKey, secret: z.string() }),
          "API key created",
        ),
        ...errors,
      },
    }),
    (c) => {
      const created = createApiKey(
        c.var.db,
        c.var.clock,
        toSessionUser(c.var.user),
        c.var.config.demo,
        c.req.valid("json"),
      );
      return c.json(created, 201);
    },
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/{id}",
      tags: ["Account"],
      summary: "Revoke an API key",
      description: "Answers 403 `demo_locked` for demo accounts.",
      request: {
        params: z.object({ id: z.string() }),
      },
      responses: {
        204: { description: "API key revoked" },
        ...errors,
      },
    }),
    (c) => {
      revokeApiKey(
        c.var.db,
        toSessionUser(c.var.user),
        c.var.config.demo,
        c.req.valid("param").id,
      );
      return c.body(null, 204);
    },
  );
