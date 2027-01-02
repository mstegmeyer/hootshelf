import { createRoute, z } from "@hono/zod-openapi";
import { compress } from "hono/compress";
import { errors, json } from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import { pull } from "./service.ts";

const SyncValue = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
  z.array(z.string()),
]);

const SyncTable = z
  .object({
    hash: z.string().openapi({ description: "SHA-256 of the table's content" }),
    columns: z.array(z.string()).optional(),
    rows: z.array(z.array(SyncValue)).optional().openapi({
      description: "Every row in `columns` order, by id",
    }),
  })
  .openapi("SyncTable");

const router = createRouter();

router.use("/pull", compress({ encoding: "gzip" }));

export const syncRoutes = router.openapi(
  createRoute({
    method: "post",
    path: "/pull",
    tags: ["Sync"],
    summary: "Pull a copy of the library",
    description:
      "Lists every table of the sync `format` with the hash of its content, read at one moment. `columns` and `rows` come only for tables whose hash differs from the one in `have`; they replace the whole table. A format this server does not support gives 400 `sync_format_unsupported`; `GET /instance` lists the supported ones as `syncFormats`.",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              format: z.number().int(),
              have: z.record(z.string(), z.string()).optional().openapi({
                description: "The hash the phone holds, by table name",
              }),
            }),
          },
        },
      },
    },
    responses: {
      200: json(
        z.object({
          format: z.number().int(),
          tables: z.record(z.string(), SyncTable),
        }),
        "Every table with its hash, and the content of those that changed",
      ),
      ...errors,
    },
  }),
  (c) => {
    const { format, have } = c.req.valid("json");
    return c.json(pull(c.var.db, c.var.user.id, format, have), 200);
  },
);
