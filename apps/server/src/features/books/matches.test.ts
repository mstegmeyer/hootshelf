import { describe, expect, it } from "vitest";
import { createTestApp } from "../../test/app.ts";
import { createUser } from "../users/service.ts";
import { createMatcher } from "./matches.ts";
import { createBook } from "./service.ts";

describe("createMatcher", () => {
  it("matches folded diacritics and eszett across title and author", async () => {
    const { db, clock, auth } = createTestApp();
    const user = await createUser(auth, {
      name: "Ada",
      email: "ada@example.net",
      password: "password123",
      role: "admin",
    });

    const strauss = createBook(
      db,
      user.id,
      {
        title: "Die Fledermaus",
        authors: ["Johann Strauß"],
      },
      clock,
    );
    const emile = createBook(
      db,
      user.id,
      {
        title: "Émile!",
        authors: ["Jean-Jacques Rousseau"],
      },
      clock,
    );
    createBook(
      db,
      user.id,
      {
        title: "Unrelated Book",
        authors: ["Someone Else"],
      },
      clock,
    );

    const match = createMatcher(db, user.id);

    expect(
      match({
        isbns: [],
        title: "Die Fledermaus",
        authors: ["Johann Strauss"],
      }).map((m) => [m.book.id, m.reason]),
    ).toEqual([[strauss, "title_author"]]);

    expect(
      match({
        isbns: [],
        title: "Emile",
        authors: ["Jean-Jacques Rousseau"],
      }).map((m) => [m.book.id, m.reason]),
    ).toEqual([[emile, "title_author"]]);
  });

  it("matches eszett in reverse direction (Strauss stored, Strauß queried)", async () => {
    const { db, clock, auth } = createTestApp();
    const user = await createUser(auth, {
      name: "Ada",
      email: "ada@example.net",
      password: "password123",
      role: "admin",
    });

    const strauss = createBook(
      db,
      user.id,
      {
        title: "Große Reise",
        authors: ["Botho Strauss"],
      },
      clock,
    );

    const match = createMatcher(db, user.id);

    expect(
      match({
        isbns: [],
        title: "Grosse Reise",
        authors: ["Botho Strauß"],
      }).map((m) => [m.book.id, m.reason]),
    ).toEqual([[strauss, "title_author"]]);
  });

  type Named = { title: string; authors: string[] };
  const named = (title: string, ...authors: string[]) => ({ title, authors });

  async function matchesOf(stored: Named | Named[], wanted: Named) {
    const { db, clock, auth } = createTestApp();
    const user = await createUser(auth, {
      name: "Ada",
      email: "ada@example.net",
      password: "password123",
      role: "admin",
    });
    for (const book of [stored].flat()) createBook(db, user.id, book, clock);
    return createMatcher(
      db,
      user.id,
    )({ isbns: [], ...wanted }).map(({ book, reason }) => [book.title, reason]);
  }

  it.each([
    [
      "an author's surname first",
      named("The Mistake", "Kennedy, Elle"),
      named("The Mistake", "Elle Kennedy"),
    ],
    [
      "a surname of two words first",
      named("Der Herbst des Patriarchen", "García Márquez, Gabriel"),
      named("Der Herbst des Patriarchen", "Gabriel García Márquez"),
    ],
    [
      "a series and volume in brackets, the author's surname first",
      named("The Mistake (Off-Campus Book 2)", "Kennedy, Elle"),
      named("The Mistake", "Elle Kennedy"),
    ],
    [
      "a series in brackets, a surname of two words first",
      named("Der Herbst des Patriarchen [Werke]", "García Márquez, Gabriel"),
      named("Der Herbst des Patriarchen", "Gabriel García Márquez"),
    ],
    [
      "a volume in brackets, which may be another one",
      named("One Piece (Band 2)", "Eiichiro Oda"),
      named("One Piece", "Eiichiro Oda"),
    ],
    [
      "a subtitle that is part of the other title",
      {
        ...named("Stay Away from Gretchen", "Susanne Abel"),
        subtitle: "Eine unmögliche Liebe",
      },
      named("Stay Away from Gretchen - Eine unmögliche Liebe", "Abel, Susanne"),
    ],
    [
      "a subtitle that is both in the title and beside it",
      { ...named("Emma: A Novel", "Jane Austen"), subtitle: "A Novel" },
      { ...named("Emma", "Jane Austen"), subtitle: "A novel" },
    ],
  ])("matches %s", async (_, untidy, tidy) => {
    expect(await matchesOf(tidy, untidy)).toEqual([
      [tidy.title, "title_author"],
    ]);
    expect(await matchesOf(untidy, tidy)).toEqual([
      [untidy.title, "title_author"],
    ]);
  });

  it("lists the book of the very same title first", async () => {
    const [volume, whole] = [
      named("One Piece (Band 2)", "Eiichiro Oda"),
      named("One Piece", "Eiichiro Oda"),
    ];
    expect(await matchesOf([volume, whole], whole)).toEqual([
      [whole.title, "title_author"],
      [volume.title, "title_author"],
    ]);
  });

  it.each([
    [
      "different volumes in brackets",
      named("One Piece (Band 1)", "Eiichiro Oda"),
      named("One Piece (Band 2)", "Eiichiro Oda"),
    ],
    [
      "different volumes after the title",
      named("One Piece 1", "Eiichiro Oda"),
      named("One Piece 2", "Eiichiro Oda"),
    ],
    [
      "volumes that only their subtitles tell apart",
      named("Star Wars", "Timothy Zahn"),
      named("Star Wars: Dark Force Rising", "Timothy Zahn"),
    ],
    [
      "a subtitle that is another one than in the other title",
      {
        ...named("Star Wars", "Timothy Zahn"),
        subtitle: "Heir to the Empire",
      },
      named("Star Wars: Dark Force Rising", "Timothy Zahn"),
    ],
    [
      "the same title by another author",
      named("The Goal (Off-Campus Book 4)", "Kennedy, Elle"),
      named("The Goal", "Eliyahu Goldratt"),
    ],
    [
      "the same title by an author of the same surname",
      named("Emma (Classics)", "Austen, Jane"),
      named("Emma", "Mary Austen"),
    ],
  ])("does not match %s", async (_, stored, wanted) => {
    expect(await matchesOf(stored, wanted)).toEqual([]);
    expect(await matchesOf(wanted, stored)).toEqual([]);
  });
});
