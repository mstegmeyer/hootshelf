import { createRoute, z } from "@hono/zod-openapi";
import { errors, json } from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import { queueNameCheck } from "../files/check-names.ts";
import {
  bookIdsIn,
  createSeries,
  deleteSeries,
  listSeries,
  renameSeries,
} from "./service.ts";

export const SeriesRef = z
  .object({
    id: z.string(),
    name: z.string(),
    position: z.number().nullable(),
  })
  .openapi("SeriesRef");

const Series = z
  .object({
    id: z.string(),
    name: z.string(),
    bookCount: z.number().int(),
    createdAt: z.number().int(),
  })
  .openapi("Series");

const Name = z.string().trim().min(1).max(200);
const NameBody = {
  required: true,
  content: { "application/json": { schema: z.object({ name: Name }) } },
};
const SeriesParams = z.object({ id: z.string() });

export const seriesRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      tags: ["Series"],
      summary: "List all series",
      description: "`bookCount` counts every book in the series.",
      responses: {
        200: json(z.object({ items: z.array(Series) }), "All series"),
        ...errors,
      },
    }),
    (c) => c.json({ items: listSeries(c.var.db) }, 200),
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/",
      tags: ["Series"],
      summary: "Create a series",
      description:
        "A name another series has, ignoring case and accents, gives 409 `series_exists`.",
      request: { body: NameBody },
      responses: { 201: json(Series, "The new series"), ...errors },
    }),
    (c) =>
      c.json(
        createSeries(c.var.db, c.var.clock, c.req.valid("json").name),
        201,
      ),
  )
  .openapi(
    createRoute({
      method: "patch",
      path: "/{id}",
      tags: ["Series"],
      summary: "Rename a series",
      description:
        "The files of its books move to the names that follow from the new one, after the answer. A name another series has, ignoring case and accents, gives 409 `series_exists`.",
      request: { params: SeriesParams, body: NameBody },
      responses: { 200: json(Series, "The renamed series"), ...errors },
    }),
    (c) => {
      const { id } = c.req.valid("param");
      const { name } = c.req.valid("json");
      // One step, so that a stop cannot keep the name without the note that
      // the files have to follow it.
      const renamed = c.var.db.transaction(() => {
        const series = renameSeries(c.var.db, id, name);
        queueNameCheck(c.var, bookIdsIn(c.var.db, id));
        return series;
      });
      return c.json(renamed, 200);
    },
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/{id}",
      tags: ["Series"],
      summary: "Delete a series",
      description:
        "Only when no book belongs to the series; otherwise 409 `series_not_empty`.",
      request: { params: SeriesParams },
      responses: { 204: { description: "Deleted" }, ...errors },
    }),
    (c) => {
      deleteSeries(c.var.db, c.req.valid("param").id);
      return c.body(null, 204);
    },
  );
