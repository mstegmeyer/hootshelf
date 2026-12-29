import { z } from "zod";
import { unwrap } from "../api.ts";
import { genreName } from "../shapes.ts";
import { defineTool } from "../tool.ts";

export const listSeries = defineTool({
  name: "list_series",
  description:
    "Lists the series, each with the number of its books, wanted and borrowed ones included. Look here before you set a series, so that no second one is created under another spelling.",
  input: z.strictObject({}),
  writes: false,
  async run({ api }) {
    const { items } = await unwrap(api.series.$get());
    return {
      series: items.map(({ name, bookCount }) => ({ name, books: bookCount })),
    };
  },
});

export const listGenres = defineTool({
  name: "list_genres",
  description:
    "Lists the genres a book can have, each with the number of its books, wanted and borrowed ones included. No tool adds a genre.",
  input: z.strictObject({}),
  writes: false,
  async run({ api }) {
    const { items } = await unwrap(api.genres.$get());
    return {
      genres: items.map((genre) => ({
        name: genreName(genre),
        books: genre.bookCount,
      })),
    };
  },
});
