import { describe, expect, it } from "vitest";
import { createTestApp } from "../../test/app.ts";

type Book = { id: string; copies: { id: string }[] };

async function setup() {
  const app = createTestApp();
  const token = await app.setupAdmin();
  const call = async (path: string, method = "GET", body?: unknown) => {
    const res = await app.request(`/api/v1${path}`, { method, token, body });
    return {
      status: res.status,
      body: res.status === 204 ? null : await res.json(),
    };
  };
  const addBook = async (title: string, copy: object | undefined = {}) => {
    const res = await call("/books", "POST", { title, copy });
    if (res.status !== 201) throw new Error(JSON.stringify(res.body));
    return res.body as Book;
  };
  const lend = async (copyId: string, contact: object = { name: "Lena" }) =>
    call("/loans/lent", "POST", { copyId, contact, startedOn: "2026-10-02" });
  const titles = async (list: string) =>
    (await call(`/loans/${list}`)).body.items.map(
      (l: { book: { title: string } }) => l.book.title,
    );
  return { ...app, call, addBook, lend, titles };
}

describe("loans", () => {
  it("lends to the known person when a typed name already exists", async () => {
    const { call, addBook, lend } = await setup();
    const dune = await addBook("Dune");
    const momo = await addBook("Momo");

    await lend(dune.copies[0]?.id ?? "", { name: "Lena K." });
    await lend(momo.copies[0]?.id ?? "", { name: "lena k." });

    const people = (await call("/contacts")).body.items;
    expect(people).toMatchObject([{ name: "Lena K.", lent: 2 }]);
  });

  it("lends a copy to a new person and lists it with where it goes back", async () => {
    const { call, addBook, lend } = await setup();
    const shelf = (await call("/locations", "POST", { name: "Shelf A" })).body;
    const book = await addBook("Dune", {
      locationId: shelf.id,
      format: "paperback",
    });

    const res = await lend(book.copies[0]?.id ?? "", { name: "Lena K." });
    expect(res.status).toBe(201);
    const { body } = await call("/loans/lent");
    expect(body).toMatchObject({
      total: 1,
      nextCursor: null,
      items: [
        {
          direction: "lent",
          startedOn: "2026-10-02",
          endedOn: null,
          book: { id: book.id, title: "Dune", thumbnailUrl: null },
          copy: { format: "paperback", locationPath: ["Shelf A"] },
          contact: { name: "Lena K." },
        },
      ],
    });
    expect((await call(`/books/${book.id}`)).body.copies[0].loan).toEqual({
      contactName: "Lena K.",
      startedOn: "2026-10-02",
    });
  });

  it("lists only the loans of one book", async () => {
    const { addBook, lend, call } = await setup();
    const dune = await addBook("Dune");
    const momo = await addBook("Momo");
    await lend(momo.copies[0]?.id ?? "");
    const loan = (await lend(dune.copies[0]?.id ?? "")).body;

    expect((await call(`/loans/lent?bookId=${dune.id}`)).body).toMatchObject({
      total: 1,
      items: [{ id: loan.id }],
    });
    await call(`/loans/${loan.id}/return`, "POST", { endedOn: "2026-10-03" });
    expect(
      (await call(`/loans/returned?bookId=${dune.id}`)).body,
    ).toMatchObject({ total: 1, items: [{ id: loan.id }] });
    expect(
      (await call(`/loans/returned?bookId=${momo.id}`)).body,
    ).toMatchObject({ total: 0, items: [] });
    const borrow = async (bookId: string) =>
      (
        await call("/loans/borrowed", "POST", {
          bookId,
          contact: { name: "Sophie" },
          startedOn: "2026-10-02",
        })
      ).body;
    await borrow(momo.id);
    const borrowed = await borrow(dune.id);
    expect(
      (await call(`/loans/borrowed?bookId=${dune.id}`)).body,
    ).toMatchObject({ total: 1, items: [{ id: borrowed.id }] });
  });

  it("lists only the loans of one person", async () => {
    const { addBook, lend, call } = await setup();
    const returned = async (title: string, name: string, endedOn: string) => {
      const { copies } = await addBook(title);
      const { body } = await lend(copies[0]?.id ?? "", { name });
      await call(`/loans/${body.id}/return`, "POST", { endedOn });
      return body as { id: string; contact: { id: string } };
    };
    const first = await returned("Dune", "Lena", "2026-10-03");
    await returned("Momo", "Sophie", "2026-10-04");
    const last = await returned("Emma", "Lena", "2026-10-05");
    const lena = first.contact.id;

    const page = (await call(`/loans/returned?contactId=${lena}&limit=1`)).body;
    expect(page).toMatchObject({ total: 2, items: [{ id: last.id }] });
    expect(
      (
        await call(
          `/loans/returned?contactId=${lena}&limit=1&cursor=${page.nextCursor}`,
        )
      ).body,
    ).toMatchObject({ total: 2, items: [{ id: first.id }], nextCursor: null });

    const lent: Record<string, string> = {};
    const borrowed: Record<string, string> = {};
    for (const name of ["Lena", "Sophie"]) {
      const book = await addBook(`Lent to ${name}`);
      lent[name] = (await lend(book.copies[0]?.id ?? "", { name })).body.id;
      borrowed[name] = (
        await call("/loans/borrowed", "POST", {
          bookId: book.id,
          contact: { name },
          startedOn: "2026-10-02",
        })
      ).body.id;
    }
    for (const [list, ids] of Object.entries({ lent, borrowed })) {
      expect(
        (await call(`/loans/${list}?contactId=${lena}`)).body,
      ).toMatchObject({ total: 1, items: [{ id: ids.Lena }] });
      expect(
        (await call(`/loans/${list}?contactId=nobody`)).body,
      ).toMatchObject({ total: 0, items: [] });
    }
  });

  it("allows one active loan per copy", async () => {
    const { addBook, lend, call } = await setup();
    const book = await addBook("Dune");
    const copyId = book.copies[0]?.id ?? "";
    const first = await lend(copyId);

    const second = await lend(copyId, { id: first.body.contact.id });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe("copy_lent");

    await call(`/loans/${first.body.id}/return`, "POST", {
      endedOn: "2026-10-20",
    });
    expect((await lend(copyId, { id: first.body.contact.id })).status).toBe(
      201,
    );
    expect((await lend("missing")).status).toBe(404);
  });

  it("returns a loan on a given day, not before it started, and keeps that day when returned again", async () => {
    const { addBook, lend, call, titles } = await setup();
    const book = await addBook("Dune");
    const loan = (await lend(book.copies[0]?.id ?? "")).body;

    const early = await call(`/loans/${loan.id}/return`, "POST", {
      endedOn: "2026-10-01",
    });
    expect(early.status).toBe(400);

    const res = await call(`/loans/${loan.id}/return`, "POST", {
      endedOn: "2026-10-20",
    });
    expect(res.status).toBe(200);
    expect(res.body.endedOn).toBe("2026-10-20");
    expect(await titles("lent")).toEqual([]);
    expect(await titles("returned")).toEqual(["Dune"]);
    expect((await call(`/books/${book.id}`)).body.copies[0].loan).toBeNull();

    const again = await call(`/loans/${loan.id}/return`, "POST", {
      endedOn: "2026-10-21",
    });
    expect(again.status).toBe(200);
    expect(again.body.endedOn).toBe("2026-10-20");
  });

  it("lends once when a lend with an id is sent again", async () => {
    const { call, addBook } = await setup();
    const dune = (await addBook("Dune")).copies[0]?.id;
    const momo = (await addBook("Momo")).copies[0]?.id;
    const id = crypto.randomUUID();
    const lend = (copyId: string | undefined, loanId: string) =>
      call("/loans/lent", "POST", {
        id: loanId,
        copyId,
        contact: { name: "Lena" },
        startedOn: "2026-10-02",
      });

    const first = await lend(dune, id);
    expect(first.status).toBe(201);
    expect(first.body.id).toBe(id);
    expect(await lend(dune, id)).toEqual(first);
    const lent = (await call("/loans/lent")).body;
    expect(lent.items.map((l: { id: string }) => l.id)).toEqual([id]);

    const elsewhere = await lend(momo, id);
    expect(elsewhere.status).toBe(409);
    expect(elsewhere.body.error.code).toBe("id_taken");
    const fresh = await lend(dune, crypto.randomUUID());
    expect(fresh.status).toBe(409);
    expect(fresh.body.error.code).toBe("copy_lent");
    expect((await lend(dune, "not-a-uuid")).status).toBe(400);
  });

  it("records borrowed books without a copy, outside the library", async () => {
    const { call, titles } = await setup();
    const book = (
      await call("/books", "POST", { title: "Klara", wantToRead: true })
    ).body;

    const res = await call("/loans/borrowed", "POST", {
      bookId: book.id,
      contact: { name: "Sophie" },
      startedOn: "2026-10-28",
      note: "Signed",
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      direction: "borrowed",
      copy: null,
      note: "Signed",
    });
    expect(await titles("borrowed")).toEqual(["Klara"]);
    expect(await titles("lent")).toEqual([]);
    expect((await call("/books")).body.items).toEqual([]);

    await call(`/loans/${res.body.id}/return`, "POST", {
      endedOn: "2026-11-02",
    });
    expect(await titles("borrowed")).toEqual([]);
    expect(await titles("returned")).toEqual(["Klara"]);
  });

  it("records a borrowed loan once when it is sent again with its id", async () => {
    const { call, titles } = await setup();
    const klara = (
      await call("/books", "POST", { title: "Klara", wantToRead: true })
    ).body;
    const momo = (
      await call("/books", "POST", { title: "Momo", wantToRead: true })
    ).body;
    const id = crypto.randomUUID();
    const borrow = (bookId: string, loanId: string = id) =>
      call("/loans/borrowed", "POST", {
        id: loanId,
        bookId,
        contact: { name: "Sophie" },
        startedOn: "2026-10-28",
      });

    const first = await borrow(klara.id);
    expect(first.status).toBe(201);
    expect(first.body.id).toBe(id);
    const again = await borrow(klara.id);
    expect(again.status).toBe(201);
    expect(again.body.id).toBe(id);
    expect(await titles("borrowed")).toEqual(["Klara"]);

    const elsewhere = await borrow(momo.id);
    expect(elsewhere.status).toBe(409);
    expect(elsewhere.body.error.code).toBe("id_taken");
    expect((await borrow(momo.id, "not-a-uuid")).status).toBe(400);
  });

  it("reopens a loan marked returned by mistake", async () => {
    const { call, addBook, lend, titles } = await setup();
    const book = await addBook("Dune");
    const copyId = book.copies[0]?.id ?? "";
    const loan = (await lend(copyId)).body;
    await call(`/loans/${loan.id}/return`, "POST", { endedOn: "2026-10-20" });

    const reopened = await call(`/loans/${loan.id}`, "PATCH", {
      endedOn: null,
    });
    expect(reopened.status).toBe(200);
    expect(reopened.body.endedOn).toBeNull();
    expect(await titles("lent")).toEqual(["Dune"]);

    await call(`/loans/${loan.id}/return`, "POST", { endedOn: "2026-10-21" });
    const next = (await lend(copyId, { name: "Ben" })).body;
    const refused = await call(`/loans/${loan.id}`, "PATCH", { endedOn: null });
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe("copy_lent");

    await call(`/loans/${next.id}/return`, "POST", { endedOn: "2026-10-22" });
    await call(`/books/${book.id}/copies/${copyId}`, "DELETE");
    const gone = await call(`/loans/${loan.id}`, "PATCH", { endedOn: null });
    expect(gone.status).toBe(409);
    expect(gone.body.error.code).toBe("conflict");
  });

  it("keeps history when the copy is removed", async () => {
    const { call, addBook, lend, titles } = await setup();
    const book = await addBook("Dune");
    await call(`/books/${book.id}/copies`, "POST", {});
    const copyId = book.copies[0]?.id ?? "";
    const loan = (await lend(copyId)).body;

    const refused = await call(`/books/${book.id}/copies/${copyId}`, "DELETE");
    expect(refused.body.error.code).toBe("copy_lent");

    await call(`/loans/${loan.id}/return`, "POST", { endedOn: "2026-10-20" });
    const removed = await call(`/books/${book.id}/copies/${copyId}`, "DELETE");
    expect(removed).toEqual({
      status: 200,
      body: { bookKept: true, bookInLibrary: true },
    });

    const history = (await call("/loans/returned")).body.items;
    expect(history).toMatchObject([
      { id: loan.id, copy: null, book: { title: "Dune" } },
    ]);
    expect(await titles("returned")).toEqual(["Dune"]);
  });

  it("keeps a book whose last copy is removed while its history remains", async () => {
    const { call, addBook, lend } = await setup();
    const book = await addBook("Dune");
    const copyId = book.copies[0]?.id ?? "";
    const loan = (await lend(copyId)).body;
    await call(`/loans/${loan.id}/return`, "POST", { endedOn: "2026-10-20" });

    const removed = await call(`/books/${book.id}/copies/${copyId}`, "DELETE");
    expect(removed.body).toEqual({ bookKept: true, bookInLibrary: false });
    expect((await call("/books")).body.items).toEqual([]);

    expect((await call(`/loans/${loan.id}`, "DELETE")).body).toEqual({
      bookKept: false,
    });
    expect((await call(`/books/${book.id}`)).status).toBe(404);
  });

  it("deleting a loan keeps a book that is still referenced", async () => {
    const { call, addBook, lend } = await setup();
    const book = await addBook("Dune");
    const loan = (await lend(book.copies[0]?.id ?? "")).body;
    const deleted = await call(`/loans/${loan.id}`, "DELETE");
    expect(deleted.status).toBe(200);
    expect(deleted.body).toEqual({ bookKept: true });
    expect((await call(`/books/${book.id}`)).status).toBe(200);
    expect((await call(`/loans/${loan.id}`, "DELETE")).status).toBe(404);
  });

  it("corrects the person, dates and note", async () => {
    const { call, addBook, lend } = await setup();
    const book = await addBook("Dune");
    const loan = (await lend(book.copies[0]?.id ?? "")).body;
    await call(`/loans/${loan.id}/return`, "POST", { endedOn: "2026-10-20" });

    const res = await call(`/loans/${loan.id}`, "PATCH", {
      contact: { name: "Sophie" },
      startedOn: "2026-10-01",
      endedOn: "2026-10-15",
      note: "Coffee stain",
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      contact: { name: "Sophie" },
      startedOn: "2026-10-01",
      endedOn: "2026-10-15",
      note: "Coffee stain",
    });

    const backwards = await call(`/loans/${loan.id}`, "PATCH", {
      startedOn: "2026-10-16",
    });
    expect(backwards.status).toBe(400);
    const unknown = await call(`/loans/${loan.id}`, "PATCH", {
      contact: { id: "missing" },
    });
    expect(unknown.status).toBe(400);
  });

  it("pages through the lists newest first", async () => {
    const { call, addBook } = await setup();
    const days = ["2026-01-05", "2026-03-01", "2026-03-01", "2026-02-10"];
    for (const [i, startedOn] of days.entries()) {
      const book = await addBook(`Book ${i}`);
      await call("/loans/lent", "POST", {
        copyId: book.copies[0]?.id,
        contact: { name: "Lena" },
        startedOn,
      });
    }
    const seen: string[] = [];
    let cursor = "";
    do {
      const { body } = await call(
        `/loans/lent?limit=3${cursor ? `&cursor=${cursor}` : ""}`,
      );
      expect(body.total).toBe(4);
      seen.push(...body.items.map((l: { startedOn: string }) => l.startedOn));
      cursor = body.nextCursor ?? "";
    } while (cursor);
    expect(seen).toEqual([
      "2026-03-01",
      "2026-03-01",
      "2026-02-10",
      "2026-01-05",
    ]);
  });

  it("pages through the returned loans, last returned first", async () => {
    const { call, addBook, lend } = await setup();
    const days = ["2026-10-05", "2026-10-20", "2026-10-20"];
    for (const [i, endedOn] of days.entries()) {
      const book = await addBook(`Book ${i}`);
      const { body } = await lend(book.copies[0]?.id ?? "");
      await call(`/loans/${body.id}/return`, "POST", {
        endedOn,
      });
    }

    const first = (await call("/loans/returned?limit=2")).body;
    const second = (
      await call(`/loans/returned?limit=2&cursor=${first.nextCursor}`)
    ).body;

    const endDays = (page: { items: { endedOn: string }[] }) =>
      page.items.map((loan) => loan.endedOn);
    expect(endDays(first)).toEqual(["2026-10-20", "2026-10-20"]);
    expect(endDays(second)).toEqual(["2026-10-05"]);
    expect(second.nextCursor).toBeNull();
  });

  it("keeps a due day on both kinds of loan, never before the start", async () => {
    const { call, addBook } = await setup();
    const dune = await addBook("Dune");
    const momo = await addBook("Momo", undefined);

    const early = await call("/loans/lent", "POST", {
      copyId: dune.copies[0]?.id,
      contact: { name: "Lena" },
      startedOn: "2026-10-02",
      dueOn: "2026-10-01",
    });
    expect(early.status).toBe(400);
    expect(early.body.error.code).toBe("due_before_start");

    const lent = await call("/loans/lent", "POST", {
      copyId: dune.copies[0]?.id,
      contact: { name: "Lena" },
      startedOn: "2026-10-02",
      dueOn: "2026-10-31",
    });
    expect(lent.body.dueOn).toBe("2026-10-31");
    const borrowed = await call("/loans/borrowed", "POST", {
      bookId: momo.id,
      contact: { name: "Jonas" },
      startedOn: "2026-10-02",
      dueOn: "2026-10-02",
    });
    expect(borrowed.body.dueOn).toBe("2026-10-02");
    const plain = await call("/loans/borrowed", "POST", {
      bookId: dune.id,
      contact: { name: "Jonas" },
      startedOn: "2026-10-02",
    });
    expect(plain.body.dueOn).toBeNull();

    const later = await call(`/loans/${lent.body.id}`, "PATCH", {
      startedOn: "2026-11-01",
    });
    expect(later.body.error.code).toBe("due_before_start");
    const moved = await call(`/loans/${lent.body.id}`, "PATCH", {
      dueOn: "2026-11-15",
    });
    expect(moved.body).toMatchObject({
      startedOn: "2026-10-02",
      dueOn: "2026-11-15",
    });
    const cleared = await call(`/loans/${lent.body.id}`, "PATCH", {
      dueOn: null,
    });
    expect(cleared.body.dueOn).toBeNull();
    const kept = await call(`/loans/${borrowed.body.id}`, "PATCH", {
      note: "Signed",
    });
    expect(kept.body.dueOn).toBe("2026-10-02");
  });

  it("puts overdue loans first, longest overdue first, with the client's today", async () => {
    const { call, addBook } = await setup();
    const loans = [
      { startedOn: "2026-01-05", dueOn: "2026-03-01" }, // overdue
      { startedOn: "2026-03-01", dueOn: null },
      { startedOn: "2026-02-10", dueOn: "2026-02-20" }, // overdue, longest
      { startedOn: "2026-02-15", dueOn: "2026-03-10" }, // due today
      { startedOn: "2026-01-20", dueOn: "2026-03-05" }, // overdue
      { startedOn: "2026-02-01", dueOn: null },
    ];
    for (const [i, loan] of loans.entries()) {
      const book = await addBook(`Book ${i}`);
      await call("/loans/lent", "POST", {
        copyId: book.copies[0]?.id,
        contact: { name: "Lena" },
        ...loan,
      });
    }
    const list = async (query: string) => {
      const seen: string[] = [];
      let cursor = "";
      do {
        const { body } = await call(
          `/loans/lent?limit=2${query}${cursor ? `&cursor=${cursor}` : ""}`,
        );
        expect(body.total).toBe(6);
        seen.push(
          ...body.items.map((l: { book: { title: string } }) => l.book.title),
        );
        cursor = body.nextCursor ?? "";
      } while (cursor);
      return seen;
    };

    expect(await list("&today=2026-03-10")).toEqual([
      "Book 2",
      "Book 0",
      "Book 4",
      "Book 1",
      "Book 3",
      "Book 5",
    ]);
    expect(await list("")).toEqual([
      "Book 1",
      "Book 3",
      "Book 2",
      "Book 5",
      "Book 4",
      "Book 0",
    ]);
  });

  it("keeps paging stable when later pages send another today or none", async () => {
    const { call, addBook } = await setup();
    // Due days straddle the days the test pages with, 2026-03-10 and
    // 2026-03-11, so a loan that changes rank between them would move.
    const dueDays = [
      "2026-03-09",
      null,
      "2026-03-10",
      "2026-03-11",
      "2026-03-12",
      null,
      "2026-03-09",
      "2026-03-11",
    ];
    for (const [i, dueOn] of dueDays.entries()) {
      const book = await addBook(`Book ${i}`);
      await call("/loans/lent", "POST", {
        copyId: book.copies[0]?.id,
        contact: { name: "Lena" },
        startedOn: `2026-02-0${i + 1}`,
        dueOn,
      });
    }
    // Every title, page by page: the first page with `firstToday`, the
    // following ones with `laterToday` (empty means no `today`).
    const pages = async (firstToday: string, laterToday: string) => {
      const seen: string[] = [];
      let cursor = "";
      do {
        const today = cursor ? laterToday : firstToday;
        const cursorQuery = cursor ? `&cursor=${cursor}` : "";
        const { body } = await call(
          `/loans/lent?limit=3${today}${cursorQuery}`,
        );
        seen.push(
          ...body.items.map((l: { book: { title: string } }) => l.book.title),
        );
        cursor = body.nextCursor ?? "";
      } while (cursor);
      return seen;
    };
    const whole = (await pages("&today=2026-03-10", "&today=2026-03-10"))
      .slice()
      .sort();
    expect(whole).toHaveLength(8);

    for (const firstToday of ["&today=2026-03-10", ""]) {
      for (const laterToday of ["&today=2026-03-11", "&today=2026-03-10", ""]) {
        const seen = await pages(firstToday, laterToday);
        const label = `first "${firstToday}", later "${laterToday}"`;
        expect(seen.slice().sort(), label).toEqual(whole);
      }
    }
  });
});
