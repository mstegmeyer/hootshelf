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
});
