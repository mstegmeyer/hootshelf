import { createRoute } from "@hono/zod-openapi";
import { binary, errors } from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import { exportDate, exportLibraryCsv, exportReadingCsv } from "./service.ts";

export const exportRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/library.csv",
      tags: ["Export"],
      summary: "Export the household library as CSV",
      description:
        "One row per physical copy and per e-book or audiobook file. UTF-8 with BOM, RFC 4180 quoting, English header row.",
      responses: {
        200: binary("The library as CSV", ["text/csv"]),
        ...errors,
      },
    }),
    (c) => {
      const csv = exportLibraryCsv(c.var.db);
      const date = exportDate(c.var.clock);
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
        "One row per read-through of the signed-in user. UTF-8 with BOM, RFC 4180 quoting, English header row.",
      responses: {
        200: binary("The reading history as CSV", ["text/csv"]),
        ...errors,
      },
    }),
    (c) => {
      const csv = exportReadingCsv(c.var.db, c.var.user.id);
      const date = exportDate(c.var.clock);
      return c.body(csv, 200, {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="hootshelf-reading-${date}.csv"`,
        "cache-control": "private, no-store",
      });
    },
  );
