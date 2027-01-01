import { createTestApp } from "@hootshelf/server/test";
import { describe, expect, test } from "vitest";
import { recordDownload } from "./downloads.ts";
import { applyPull } from "./pull.ts";
import { bookFile, type LocalDb } from "./schema.ts";
import {
  addAudiobooks,
  buildLibrary,
  largeLibrary,
  localCopy,
  ok,
  pullInto,
} from "./test/fixture.ts";
import { wantedPlaces } from "./wanted-places.ts";

describe("where the wanted books are", () => {
  test("the way to get at each, a shelf at home first", async () => {
    const server = createTestApp();
    const library = await buildLibrary(server);
    const { only: audioOnly } = await addAudiobooks(server, library);
    const { admin, member, books } = library;
    const wanted = {
      onAShelf: books.momo,
      // One copy of it is lent out.
      onTheOtherShelf: books.dune,
      withoutPlace: books.hobbit,
      lent: books.messiah,
      borrowed: books.borrowed,
      ebook: books.ebook,
      audiobook: audioOnly,
      outside: books.wanted,
    };
    for (const bookId of Object.values(wanted)) {
      await ok(
        member.api.reading.books[":bookId"].$put({
          param: { bookId },
          json: { status: "want", date: "2026-11-01" },
        }),
      );
    }
    const db = localCopy();
    await pullInto(db, admin.api);
    const places = () => {
      const byId = wantedPlaces(db, member.id);
      return Object.fromEntries(
        Object.entries(wanted).map(([name, id]) => [name, byId.get(id)]),
      );
    };

    expect(places()).toEqual({
      onAShelf: { kind: "shelf", name: "Shelf A" },
      onTheOtherShelf: { kind: "shelf", name: "Study" },
      withoutPlace: { kind: "home" },
      lent: { kind: "lent", name: "Lena" },
      borrowed: { kind: "borrowed", name: "Marta" },
      ebook: { kind: "file", format: "ebook" },
      audiobook: { kind: "file", format: "audiobook" },
      outside: { kind: "outside" },
    });

    for (const { id, bookId, format, size } of db
      .select()
      .from(bookFile)
      .all()) {
      recordDownload(db, { fileId: id, bookId, format, size, how: "hand" });
    }
    expect(places()).toMatchObject({
      onAShelf: { kind: "shelf", name: "Shelf A" },
      ebook: { kind: "here" },
      audiobook: { kind: "here" },
    });
  });

  test("with a fixed number of statements", () => {
    const statementsFor = (size: number) => {
      let statements = 0;
      const db: LocalDb = localCopy({
        logger: { logQuery: () => statements++ },
      });
      applyPull(db, largeLibrary(size));
      statements = 0;
      expect(wantedPlaces(db, "user-1").size).toBeGreaterThan(0);
      return statements;
    };
    expect(statementsFor(3000)).toBe(statementsFor(30));
  });
});
