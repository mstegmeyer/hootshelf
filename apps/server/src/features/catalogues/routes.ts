import { createRoute, z } from "@hono/zod-openapi";
import { requireAdmin } from "../../api/guards.ts";
import { errors, json } from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import { catalogueIds } from "../../config.ts";
import {
  getCatalogueSettings,
  testCatalogues,
  testStatuses,
  testTargetIds,
  updateCatalogueSettings,
} from "./service.ts";

const CatalogueIdSchema = z.enum(catalogueIds);

const SettingSourceSchema = z.enum(["env", "database", "none"]);

const CatalogueEntrySchema = z.object({
  id: CatalogueIdSchema,
  enabled: z.boolean(),
  status: z.enum(["on", "off", "needs_key"]),
});

const CatalogueSettingsSchema = z
  .object({
    catalogues: z.array(CatalogueEntrySchema).openapi({
      description: "The metadata catalogues in the order lookups ask them",
    }),
    dnbFirstForGerman: z.boolean().openapi({
      description:
        "Whether ISBNs ask the national catalogue of their country first regardless of the configured order: 978-3 the DNB, 978-2 and 979-10 the BnF, 978-84 and 979-13 the BNE",
    }),
    googleBooksKey: z.object({
      source: SettingSourceSchema,
      lastFour: z.string().nullable().openapi({
        description:
          "The last four characters of the active key, when set; the full key is never returned",
      }),
    }),
    dnbCovers: z.object({
      enabled: z.boolean(),
      source: SettingSourceSchema,
    }),
  })
  .openapi("CatalogueSettings");

const UpdateCataloguesSchema = z.object({
  order: z
    .array(CatalogueIdSchema)
    .min(1)
    .max(catalogueIds.length)
    .refine(
      (list) => new Set(list).size === list.length,
      "order must list each catalogue once",
    )
    .optional()
    .openapi({ description: "Catalogues left out are asked last" }),
  enabled: z
    .object({
      openlibrary: z.boolean().optional(),
      googlebooks: z.boolean().optional(),
      dnb: z.boolean().optional(),
      bnf: z.boolean().optional(),
      bne: z.boolean().optional(),
    })
    .optional(),
  dnbFirstForGerman: z.boolean().optional(),
  googleBooksApiKey: z.string().max(256).nullable().optional(),
  dnbCovers: z.boolean().optional(),
});

const CatalogueTestResultSchema = z.object({
  id: z.enum(testTargetIds),
  status: z.enum(testStatuses),
  durationMs: z.number().int().nullable(),
  httpStatus: z.number().int().nullable(),
});

const CatalogueTestReportSchema = z
  .object({
    isbn: z.string(),
    results: z.array(CatalogueTestResultSchema),
  })
  .openapi("CatalogueTestReport");

const router = createRouter();
router.use(requireAdmin);

export const cataloguesRoutes = router
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      tags: ["Catalogues"],
      summary: "Get catalogue settings",
      description:
        "Returns the catalogue order, on/off status, whether a Google Books API key is set (never the key itself) and whether DNB covers are enabled.",
      responses: {
        200: json(CatalogueSettingsSchema, "Current catalogue settings"),
        ...errors,
      },
    }),
    (c) => c.json(getCatalogueSettings(c.var.db, c.var.config.catalogues), 200),
  )
  .openapi(
    createRoute({
      method: "patch",
      path: "/",
      tags: ["Catalogues"],
      summary: "Update catalogue settings",
      description:
        "Updates catalogue order, enabled switches, the Google Books API key or DNB covers. Environment variables still take precedence when set. Answers 403 `demo_locked` in demo mode.",
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: UpdateCataloguesSchema } },
        },
      },
      responses: {
        200: json(CatalogueSettingsSchema, "Updated catalogue settings"),
        ...errors,
      },
    }),
    (c) =>
      c.json(
        updateCatalogueSettings(
          c.var.db,
          c.var.config.catalogues,
          c.req.valid("json"),
          c.var.config.demo,
        ),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/test",
      tags: ["Catalogues"],
      summary: "Test all catalogues",
      description:
        "Asks each enabled catalogue (and DNB covers, when enabled) for a known ISBN, the BnF and the BNE for one of their own country, and reports how long each took or why it failed. Pass `?target=` to test a single catalogue.",
      request: {
        query: z.object({
          target: z.enum(testTargetIds).optional(),
        }),
      },
      responses: {
        200: json(CatalogueTestReportSchema, "Test results per catalogue"),
        ...errors,
      },
    }),
    async (c) =>
      c.json(
        await testCatalogues(
          c.var.db,
          c.var.config.catalogues,
          c.req.valid("query").target,
        ),
        200,
      ),
  );
