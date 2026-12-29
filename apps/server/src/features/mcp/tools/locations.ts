import { z } from "zod";
import { unwrap } from "../api.ts";
import { defineTool } from "../tool.ts";

export const listLocations = defineTool({
  name: "list_locations",
  description:
    "Lists the places where books stand, each with its full path and the number of books there, including the places inside.",
  input: z.strictObject({}),
  writes: false,
  async run({ api }) {
    const { items } = await unwrap(api.locations.$get());
    return {
      places: items.map(({ id, path, bookCount }) => ({
        id,
        path: path.join(" > "),
        books: bookCount,
      })),
    };
  },
});
