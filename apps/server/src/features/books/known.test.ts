import { describe, expect, it } from "vitest";
import { createTestApp } from "../../test/app.ts";

type Known = {
  book: { id: string };
  match: string;
  inLibrary: boolean;
  reading: { status: string } | null;
};

const isbn = "9783608938043";

async function setup() {
  const app = createTestApp();
  const token = await app.setupAdmin();
  const call = async (
    path: string,
    method = "GET",
    body?: unknown,
    as = token,
  ) => {
    const res = await app.request(`/api/v1${path}`, {
      method,
      token: as,
      body,
    });
    return { status: res.status, body: await res.json() };
  };
  const add = async (input: object, as = token) => {
    const res = await call("/books", "POST", input, as);
    if (res.status !== 201) throw new Error(JSON.stringify(res.body));
    return res.body.id as string;
  };
  const borrow = (input: object) =>
    add({ ...input, borrowedFrom: { name: "Lena" }, borrowedOn: "2020-01-02" });
  const member = async () => {
    const email = "kim@example.com";
    await call("/users", "POST", {
      name: "Kim",
      email,
      password: "password123",
      role: "member",
    });
    return (await app.signIn(email, "password123")).token ?? "";
  };
  const known = async (query: Record<string, string | string[]>) => {
    const params = new URLSearchParams(
      Object.entries(query).flatMap(([name, values]) =>
        [values].flat().map((value) => [name, value]),
      ),
    );
    const res = await call(`/books/known?${params}`);
    if (res.status !== 200) throw new Error(JSON.stringify(res.body));
    return res.body.items as Known[];
  };
  return { call, add, borrow, member, known };
}

const found = (items: Known[]) =>
  items.map((item) => [item.book.id, item.match, item.inLibrary]);

describe("known books", () => {
  it("finds a borrowed and a wanted book by text", async () => {
    const { call, add, borrow, known } = await setup();
    const borrowed = await borrow({ title: "Dune" });
    const wanted = await add({ title: "Dune Messiah", wantToRead: true });

    expect(found(await known({ q: "dune" }))).toEqual([
      [borrowed, "text", false],
      [wanted, "text", false],
    ]);
    expect((await call("/books?q=dune")).body.items).toEqual([]);
  });

  it("puts the library's books first in a search by text", async () => {
    const { add, borrow, known } = await setup();
    const borrowed = await borrow({ title: "Dune" });
    const owned = await add({ title: "Dune Messiah", copy: {} });

    expect(found(await known({ q: "dune" }))).toEqual([
      [owned, "text", true],
      [borrowed, "text", false],
    ]);
  });

  it("does not find by text a book only another member wants", async () => {
    const { add, member, known } = await setup();
    const id = await add({ title: "Dune", wantToRead: true }, await member());

    expect(await known({ q: "dune" })).toEqual([]);
    const byTitle = await known({ title: "Dune" });
    expect(found(byTitle)).toEqual([[id, "title_author", false]]);
    expect(byTitle[0]?.reading).toBeNull();
  });

  it("finds by ISBN a book returned long ago", async () => {
    const { call, borrow, known } = await setup();
    const id = await borrow({ title: "Momo", isbns: [isbn] });
    const loan = (await call("/loans/borrowed")).body.items[0];
    await call(`/loans/${loan.id}/return`, "POST", { endedOn: "2020-02-02" });

    expect(found(await known({ isbn }))).toEqual([[id, "isbn", false]]);
    expect(await known({ q: "momo" })).toEqual([]);
  });

  it("finds another edition by title and author", async () => {
    const { add, known } = await setup();
    const id = await add({
      title: "Émile",
      authors: ["Jean-Jacques Rousseau"],
      copy: {},
    });
    const withIsbn = await add({ title: "Momo", isbns: [isbn], copy: {} });

    expect(
      found(await known({ title: "EMILE", author: "jean-jacques rousseau" })),
    ).toEqual([[id, "title_author", true]]);
    expect(
      found(
        await known({
          isbn,
          title: "emile",
          author: ["Jean-Jacques Rousseau", "Someone Else"],
        }),
      ),
    ).toEqual([
      [withIsbn, "isbn", true],
      [id, "title_author", true],
    ]);
  });

  it("refuses q together with title, and neither", async () => {
    const { call } = await setup();

    for (const query of [
      "q=dune&title=Dune",
      "q=dune&isbn=9783608938043",
      "q=dune&author=Herbert",
      "author=Herbert",
      "q=%20",
      "",
    ]) {
      const res = await call(`/books/known?${query}`);
      expect(res.status, query).toBe(400);
    }
  });
});
