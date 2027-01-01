import { createTestApp } from "@hootshelf/server/test";
import { expect, test } from "vitest";
import { booksWithoutGenre, libraryGenres, listGenres } from "./genres.ts";
import { listLibrary } from "./library.ts";
import { buildLibrary, localCopy, ok, pullInto } from "./test/fixture.ts";

test("the genres equal GET /genres, built-in and custom, with and without books", async () => {
  const library = await buildLibrary(createTestApp());
  const { api } = library.admin;
  await ok(api.genres.$post({ json: { name: "Cookbooks" } }));
  const db = localCopy();
  await pullInto(db, api);

  const remote = await ok(api.genres.$get());
  expect(listGenres(db)).toEqual(remote.items);

  const byId = new Map(listGenres(db).map((g) => [g.id, g]));
  expect(byId.get(library.genres.scienceFiction)?.bookCount).toBe(2);
  expect(byId.get(library.genres.boardGames)?.bookCount).toBe(1);
  expect(listGenres(db).find((g) => g.name === "Cookbooks")).toMatchObject({
    key: null,
    bookCount: 0,
  });
  expect(listGenres(db).some((g) => g.key && g.bookCount === 0)).toBe(true);
});

test("the books without a genre are those the Library's filter finds", async () => {
  const library = await buildLibrary(createTestApp());
  const db = localCopy();
  await pullInto(db, library.admin.api);

  const { total } = listLibrary(db, library.admin.id, { genre: "none" });
  expect(total).toBeGreaterThan(0);
  expect(booksWithoutGenre(db)).toBe(total);
});

test("the books beside a genre are those the Library shows for it", async () => {
  const library = await buildLibrary(createTestApp());
  const { api } = library.admin;
  const { scienceFiction, boardGames } = library.genres;
  // Wished for only: no copy and no file.
  await ok(
    api.books.$post({
      json: { title: "Wished", genreId: scienceFiction, wantToRead: true },
    }),
  );
  await ok(
    api.books.$post({
      json: { title: "Wanted game", genreId: boardGames, wantToRead: true },
    }),
  );
  const db = localCopy();
  await pullInto(db, api);

  for (const { id, bookCount } of libraryGenres(db)) {
    const { total } = listLibrary(db, library.admin.id, { genre: id });
    expect(bookCount).toBe(total);
  }
  expect(listGenres(db).find((g) => g.id === scienceFiction)?.bookCount).toBe(
    3,
  );
});
