import { createRoute, z } from "@hono/zod-openapi";
import { errors, json } from "../../api/openapi.ts";
import { createRouter } from "../../api/router.ts";
import {
  createLocation,
  deleteLocation,
  listLocations,
  moveContents,
  updateLocation,
} from "./service.ts";

const Location = z
  .object({
    id: z.string(),
    parentId: z.string().nullable(),
    name: z.string(),
    path: z.array(z.string()),
    bookCount: z.number().int(),
  })
  .openapi("Location");

const Name = z.string().trim().min(1).max(100);
const LocationParams = z.object({ id: z.string() });

export const locationsRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      tags: ["Locations"],
      summary: "List all locations",
      description:
        "The whole tree in depth-first order. `bookCount` includes the locations inside.",
      responses: {
        200: json(z.object({ items: z.array(Location) }), "All locations"),
        ...errors,
      },
    }),
    (c) => c.json({ items: listLocations(c.var.db) }, 200),
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/",
      tags: ["Locations"],
      summary: "Create a location",
      description:
        "An unknown `parentId` gives 400 `bad_request`; a name another location under the same parent has, ignoring case and accents, 409 `location_exists`.",
      request: {
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({
                name: Name,
                parentId: z.string().nullable().optional(),
              }),
            },
          },
        },
      },
      responses: { 201: json(Location, "The new location"), ...errors },
    }),
    (c) => c.json(createLocation(c.var.db, c.req.valid("json")), 201),
  )
  .openapi(
    createRoute({
      method: "patch",
      path: "/{id}",
      tags: ["Locations"],
      summary: "Rename or move a location",
      description:
        "An unknown `parentId` gives 400 `bad_request`; moving a location inside itself 409 `location_cycle`. A name another location under the (new) parent has, ignoring case and accents, gives 409 `location_exists`, so renaming into a taken name and moving under a parent that has a child of the same name are both refused.",
      request: {
        params: LocationParams,
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({
                name: Name.optional(),
                parentId: z.string().nullable().optional(),
              }),
            },
          },
        },
      },
      responses: { 200: json(Location, "The changed location"), ...errors },
    }),
    (c) =>
      c.json(
        updateLocation(c.var.db, c.req.valid("param").id, c.req.valid("json")),
        200,
      ),
  )
  .openapi(
    createRoute({
      method: "delete",
      path: "/{id}",
      tags: ["Locations"],
      summary: "Delete a location",
      description:
        "Without `moveContentsTo` the location must be empty: 409 `location_not_empty` while copies or other locations are inside. With it, the copies (lent ones too) and the locations directly inside move there first, in the same step: to another location, or with `nowhere` the copies become unplaced and the locations top-level. An unknown target gives 404 `not_found`, the location itself or one inside it 409 `location_cycle`. A location inside that has the name of one already in the target gives 409 `location_exists`.",
      request: {
        params: LocationParams,
        query: z.object({
          moveContentsTo: z.string().min(1).optional().openapi({
            description:
              "A location id, or `nowhere`, for what the location holds",
          }),
        }),
      },
      responses: { 204: { description: "Deleted" }, ...errors },
    }),
    (c) => {
      const { moveContentsTo } = c.req.valid("query");
      deleteLocation(
        c.var.db,
        c.req.valid("param").id,
        moveContentsTo === "nowhere" ? null : moveContentsTo,
      );
      return c.body(null, 204);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/{id}/move-books",
      tags: ["Locations"],
      summary: "Move all copies out of a location",
      description:
        "Moves every copy standing directly in the location, lent ones too, to `to`, or unplaces them with `null`. The locations inside stay. An unknown `to` gives 404 `not_found`, the location itself or one inside it 409 `location_cycle`.",
      request: {
        params: LocationParams,
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({ to: z.string().nullable() }),
            },
          },
        },
      },
      responses: {
        200: json(
          z.object({ moved: z.number().int() }),
          "How many copies moved",
        ),
        ...errors,
      },
    }),
    (c) =>
      c.json(
        {
          moved: moveContents(
            c.var.db,
            c.req.valid("param").id,
            c.req.valid("json").to,
          ),
        },
        200,
      ),
  );
