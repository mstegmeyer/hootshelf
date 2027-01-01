import { createTestApp } from "@hootshelf/server/test";
import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { type LoanList, lateBookIds, listLoans } from "./loans.ts";
import { loan } from "./schema.ts";
import { buildLibrary, localCopy, ok, pullInto } from "./test/fixture.ts";

async function setup() {
  const library = await buildLibrary(createTestApp());
  const { api } = library.admin;
  const book = (id: string) =>
    ok(api.books[":id"].$get({ param: { id } })).then((b) => b.copies);

  // Two loans that start and end on the same day exercise the id tie-break,
  // and a finished borrowing shows history of both directions.
  const [duneCopy, studyCopy] = await book(library.books.dune);
  const quizCopy = (await book(library.books.quiz))[0];
  const frankCopy = (await book(library.books.frankenstein))[0];
  if (!duneCopy || !studyCopy || !quizCopy || !frankCopy) {
    throw new Error("the fixture lost a copy");
  }
  for (const copy of [quizCopy, frankCopy]) {
    const made = await ok(
      api.loans.lent.$post({
        json: {
          copyId: copy.id,
          contact: { name: "Lena" },
          startedOn: "2026-11-06",
        },
      }),
    );
    await ok(
      api.loans[":id"].return.$post({
        param: { id: made.id },
        json: { endedOn: "2026-11-20" },
      }),
    );
  }
  const borrowedBack = await ok(
    api.loans.borrowed.$post({
      json: {
        bookId: library.books.emma,
        contact: { name: "Marta" },
        startedOn: "2026-09-01",
      },
    }),
  );
  await ok(
    api.loans[":id"].return.$post({
      param: { id: borrowedBack.id },
      json: { endedOn: "2026-09-20" },
    }),
  );

  const db = localCopy();
  await pullInto(db, api);
  return { ...library, db, duneCopy, studyCopy, quizCopy };
}

const lists: LoanList[] = ["lent", "borrowed", "returned"];

describe("loans parity", () => {
  test("every list equals the API's, with and without the copy filter", async () => {
    const { db, admin, duneCopy, studyCopy, quizCopy } = await setup();
    const copyIds = [undefined, duneCopy.id, studyCopy.id, quizCopy.id, "x"];
    for (const list of lists) {
      for (const copyId of copyIds) {
        const remote = await ok(
          admin.api.loans[list].$get({ query: { copyId, limit: "100" } }),
        );
        expect(listLoans(db, list, { copyId }), `${list} ${copyId}`).toEqual({
          items: remote.items,
          total: remote.total,
        });
      }
    }
  });

  test("every list equals the API's for one person and for one book", async () => {
    const { db, admin, books } = await setup();
    const all = lists.flatMap((list) => listLoans(db, list).items);
    const lena = all.find(({ contact }) => contact.name === "Lena")?.contact.id;
    const queries = [
      { contactId: lena },
      ...[...new Set(all.map(({ contact }) => contact.id))].map(
        (contactId) => ({ contactId }),
      ),
      { bookId: books.dune },
      { bookId: books.hobbit },
      { bookId: books.emma },
      { bookId: books.hobbit, contactId: lena },
      { contactId: "x" },
    ];
    for (const list of lists) {
      for (const query of queries) {
        const remote = await ok(
          admin.api.loans[list].$get({ query: { ...query, limit: "100" } }),
        );
        expect(
          listLoans(db, list, query),
          `${list} ${JSON.stringify(query)}`,
        ).toEqual({ items: remote.items, total: remote.total });
      }
    }
    const returned = listLoans(db, "returned").items;
    const hers = returned.filter(({ contact }) => contact.id === lena);
    expect(hers).toHaveLength(2);
    expect(listLoans(db, "returned", { contactId: lena }).items).toEqual(hers);
  });

  test("overdue loans come first with today, as from the API", async () => {
    const { db, admin } = await setup();
    const open = [
      ...(await ok(admin.api.loans.lent.$get({ query: {} }))).items,
      ...(await ok(admin.api.loans.borrowed.$get({ query: {} }))).items,
    ];
    // Due days after every start, around the days below; one loan has none.
    const dueDays = ["2026-11-10", "2026-12-24", "2026-11-08", "2026-12-01"];
    for (const [i, item] of open.entries()) {
      const dueOn = dueDays[i];
      if (!dueOn) continue;
      await ok(
        admin.api.loans[":id"].$patch({
          param: { id: item.id },
          json: { dueOn },
        }),
      );
    }
    await pullInto(db, admin.api);
    for (const today of [undefined, "2026-11-09", "2026-12-20"]) {
      for (const list of ["lent", "borrowed"] as const) {
        const remote = await ok(
          admin.api.loans[list].$get({ query: { today, limit: "100" } }),
        );
        expect(listLoans(db, list, { today }), `${list} ${today}`).toEqual({
          items: remote.items,
          total: remote.total,
        });
      }
    }
    expect(
      listLoans(db, "lent", { today: "2026-12-20" }).items.some(
        (item) => item.dueOn !== null,
      ),
    ).toBe(true);
  });

  test("books are late from the day after they were due, unless borrowed or back", async () => {
    const { db } = await setup();
    const [lent, other] = listLoans(db, "lent").items;
    const [borrowed] = listLoans(db, "borrowed").items;
    if (!lent || !other || !borrowed) throw new Error("the fixture changed");
    expect(lateBookIds(db, "2026-12-20")).toEqual(new Set());

    for (const { id } of [lent, borrowed]) {
      db.update(loan).set({ dueOn: "2026-12-19" }).where(eq(loan.id, id)).run();
    }
    db.update(loan)
      .set({ dueOn: "2026-12-20" })
      .where(eq(loan.id, other.id))
      .run();
    expect(lateBookIds(db, "2026-12-19")).toEqual(new Set());
    expect(lateBookIds(db, "2026-12-20")).toEqual(new Set([lent.book.id]));
    expect(lateBookIds(db, "2026-12-21")).toEqual(
      new Set([lent.book.id, other.book.id]),
    );

    db.update(loan)
      .set({ endedOn: "2026-12-20" })
      .where(eq(loan.id, lent.id))
      .run();
    expect(lateBookIds(db, "2026-12-20")).toEqual(new Set());
  });

  test("a loan just returned keeps its place while it is kept", async () => {
    const { db } = await setup();
    const today = "2026-12-20";
    const ids = (list: LoanList, kept?: string[]) =>
      listLoans(db, list, { today, kept }).items.map((item) => item.id);
    const [newer = "", older = ""] = ids("lent");
    // The overdue one comes first, although it is the older one.
    db.update(loan)
      .set({ dueOn: "2026-12-01" })
      .where(eq(loan.id, older))
      .run();
    const before = ids("returned");
    for (const id of [older, newer]) {
      db.update(loan).set({ endedOn: today }).where(eq(loan.id, id)).run();
      expect(ids("lent", [older, newer])).toEqual([older, newer]);
      expect(ids("returned", [older, newer])).toEqual(before);
    }
    expect(ids("lent", [newer])).toEqual([newer]);
    expect(ids("borrowed", [older, newer])).toEqual(ids("borrowed"));
    expect(ids("returned")).toHaveLength(before.length + 2);
  });

  test("the fixture covers active, returned and borrowed loans", async () => {
    const { db, duneCopy } = await setup();
    expect(listLoans(db, "lent").total).toBe(2);
    expect(listLoans(db, "borrowed").items.map((l) => l.book.title)).toEqual([
      "Borrowed Book",
    ]);
    expect(listLoans(db, "borrowed").items[0]?.copy).toBeNull();
    expect(listLoans(db, "returned").total).toBe(4);
    expect(listLoans(db, "lent", { copyId: duneCopy.id }).total).toBe(1);
  });
});
