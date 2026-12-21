import { createRoute, z } from "@hono/zod-openapi";
import { binary, errors, TimeZone } from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import { exportDate, exportLibraryCsv, exportReadingCsv } from "./service.ts";

const ExportQuery = z.object({ timeZone: TimeZone.optional() });

export const exportRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/library.csv",
      tags: ["Export"],
      summary: "Export the household library as CSV",
      description:
        "One row per physical copy and per e-book or audiobook file. UTF-8 with BOM, RFC 4180 quoting, English header row; genres and formats are named in English. The reading status is the signed-in user's. The \"Added\" column and the file name's date are days in `timeZone` (UTC without it).",
      request: { query: ExportQuery },
      responses: {
        200: binary("The library as CSV", ["text/csv"]),
        ...errors,
      },
    }),
    (c) => {
      const { timeZone } = c.req.valid("query");
      const csv = exportLibraryCsv(c.var.db, c.var.user.id, timeZone);
      const date = exportDate(c.var.clock, timeZone);
      return c.body(csv, 200, {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="hootshelf-library-${date}.csv"`,
        "cache-control": "private, no-store",
      });
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/reading.csv",
      tags: ["Export"],
      summary: "Export the signed-in user's reading history as CSV",
      description:
        "One row per read-through of the signed-in user. UTF-8 with BOM, RFC 4180 quoting, English header row. The last page and last time (h:mm:ss) columns hold the latest progress entry. The file name's date is today in `timeZone` (UTC without it).",
      request: { query: ExportQuery },
      responses: {
        200: binary("The reading history as CSV", ["text/csv"]),
        ...errors,
      },
    }),
    (c) => {
      const csv = exportReadingCsv(c.var.db, c.var.user.id);
      const date = exportDate(c.var.clock, c.req.valid("query").timeZone);
      return c.body(csv, 200, {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="hootshelf-reading-${date}.csv"`,
        "cache-control": "private, no-store",
      });
    },
  );
