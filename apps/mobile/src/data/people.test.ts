import { createTestApp } from "@hootshelf/server/test";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, test } from "vitest";
import { findLoan, listLoans } from "./loans.ts";
import {
  byPerson,
  findPerson,
  houseFaces,
  memberReading,
  namesakes,
  openLoans,
  peopleAtRest,
  returnedBeside,
} from "./people.ts";
import { lendCopy } from "./queue.ts";
import { contact, loan, member, reading } from "./schema.ts";
import { sync } from "./sync.ts";
import {
  buildLibrary,
  type Library,
  localCopy,
  ok,
  pullInto,
} from "./test/fixture.ts";
import { setup as setupQueue } from "./test/queue-setup.ts";

/** The household with Lena and Tom late, Jonas without a day and a book of Aylin's. */
async function awayLibrary() {
  const library = await buildLibrary(createTestApp());
  const { api } = library.admin;
  for (const list of ["lent", "borrowed"] as const) {
    const { items } = await ok(api.loans[list].$get({ query: {} }));
    for (const { id } of items) {
      await ok(
        api.loans[":id"].return.$post({
          param: { id },
          json: { endedOn: "2026-11-20" },
        }),
      );
    }
  }
  const lend = async (bookId: string, name: string, dueOn?: string) => {
    const { copies } = await ok(
      api.books[":id"].$get({ param: { id: bookId } }),
    );
    await ok(
      api.loans.lent.$post({
        json: {
          copyId: copies[0]?.id ?? "",
          contact: { name },
          startedOn: "2026-12-01",
          dueOn,
        },
      }),
    );
  };
  await lend(library.books.hobbit, "Jonas");
  await lend(library.books.quiz, "Tom", "2027-01-07");
  await lend(library.books.dune, "Lena", "2026-12-26");
  await ok(
    api.loans.borrowed.$post({
      json: {
        bookId: library.books.wanted,
        contact: { name: "Aylin" },
        startedOn: "2026-12-05",
        dueOn: "2027-01-29",
      },
    }),
  );
  return library;
}

let library: Library;
beforeAll(async () => {
  library = await awayLibrary();
});

async function copyOfLibrary() {
  const db = localCopy();
  await pullInto(db, library.admin.api);
  const idOf = (name: string) =>
    db.select().from(contact).where(eq(contact.name, name)).get()?.id ?? "";
  return { db, idOf };
}

describe("open loans", () => {
  test("stand late ones first, then the others, then what is borrowed", async () => {
    const { db } = await copyOfLibrary();
    const cards = openLoans(db, "2027-01-10");
    expect(
      cards.map(({ loan, daysLate }) => [
        loan.contact.name,
        loan.direction,
        daysLate,
      ]),
    ).toEqual([
      ["Lena", "lent", 15],
      ["Tom", "lent", 3],
      ["Jonas", "lent", 0],
      ["Aylin", "borrowed", 0],
    ]);
    expect(openLoans(db, "2026-12-26")[0]?.daysLate).toBe(0);
    expect(openLoans(localCopy(), "2027-01-10")).toEqual([]);
  });

  test("a borrowed book is late too, below everything lent", async () => {
    const { db } = await copyOfLibrary();
    expect(openLoans(db, "2027-02-01").at(-1)).toMatchObject({
      loan: { contact: { name: "Aylin" } },
      daysLate: 3,
    });
  });

  test("one just returned keeps its place and its days while it is kept", async () => {
    const { db } = await copyOfLibrary();
    const before = openLoans(db, "2027-01-10");
    const late = before[1]?.loan.id ?? "";
    db.update(loan)
      .set({ endedOn: "2027-01-10" })
      .where(eq(loan.id, late))
      .run();
    const kept = openLoans(db, "2027-01-10", { kept: [late] });
    expect(kept.map(({ loan, daysLate }) => [loan.id, daysLate])).toEqual(
      before.map(({ loan, daysLate }) => [loan.id, daysLate]),
    );
    expect(kept[1]?.loan.endedOn).toBe("2027-01-10");
    expect(openLoans(db, "2027-01-10")).toHaveLength(3);
  });

  test("is not among what came back while its card still stands", async () => {
    const { db, idOf } = await copyOfLibrary();
    const lena = idOf("Lena");
    const open = openLoans(db, "2027-01-10")[0]?.loan.id ?? "";
    const before = returnedBeside(db, lena, [open]);
    db.update(loan)
      .set({ endedOn: "2027-01-10" })
      .where(eq(loan.id, open))
      .run();
    expect(returnedBeside(db, lena, [open])).toEqual(before);
    expect(returnedBeside(db, lena, []).map(({ id }) => id)).toContain(open);
  });

  test("of one person are only theirs", async () => {
    const { db, idOf } = await copyOfLibrary();
    expect(
      openLoans(db, "2027-01-10", { contactId: idOf("Aylin") }).map(
        ({ loan }) => loan.book.title,
      ),
    ).toEqual(["Wish List Book"]);
  });
});

describe("people without an open loan", () => {
  test("are by name, also those who never had one", async () => {
    const { db } = await copyOfLibrary();
    expect(
      peopleAtRest(db).map(({ name, lastLoanOn }) => [name, lastLoanOn]),
    ).toEqual([
      ["Élodie", null],
      ["Marta", "2026-10-01"],
      ["Ömer", null],
      ["Øystein", null],
      ["zoë", null],
    ]);
  });

  test("with one name need something to tell them apart", () => {
    const people = [
      { id: "1", name: "Lena" },
      { id: "2", name: "Tom" },
      { id: "3", name: "léna" },
    ];
    expect(namesakes(people)).toEqual(new Set(["1", "3"]));
    expect(namesakes([])).toEqual(new Set());
  });
});

describe("a person", () => {
  test("lent to offline is found after the server gave them another id", async () => {
    const h = await setupQueue();
    lendCopy(h.db, h.actor, {
      copyId: h.copies.dune,
      contact: { name: "Nina" },
      startedOn: "2026-11-10",
    });
    const madeUp = h.db
      .select()
      .from(contact)
      .where(eq(contact.name, "Nina"))
      .get();
    expect(findPerson(h.db, madeUp?.id ?? "")?.lent).toBe(1);
    expect(await sync(h.db, h.server)).toEqual({ status: "synced" });
    expect(findPerson(h.db, madeUp?.id ?? "")).toBeUndefined();
    expect(findPerson(h.db, madeUp?.id ?? "", "Nina")).toMatchObject({
      name: "Nina",
      lent: 1,
    });
  });
});

describe("the faces of the house", () => {
  test("are everybody but you, with what they read and did last", async () => {
    const { db } = await copyOfLibrary();
    const { admin, member: ben } = library;
    expect(houseFaces(db, admin.id).map((face) => face.user.name)).toEqual([
      "Ben",
    ]);
    expect(houseFaces(db, admin.id)[0]?.reading?.title).toBe("Emma");
    expect(houseFaces(db, admin.id)[0]?.latest).toMatchObject({
      user: { id: ben.id },
      kind: "added",
    });
    expect(houseFaces(db, ben.id).map((face) => face.user.id)).toEqual([
      admin.id,
    ]);
    expect(houseFaces(localCopy(), admin.id)).toEqual([]);
  });

  test("are by name, and there for who reads nothing", async () => {
    const { db } = await copyOfLibrary();
    db.insert(member)
      .values([
        { id: "u3", name: "Ada" },
        { id: "u4", name: "Cem" },
      ])
      .run();
    expect(
      houseFaces(db, library.admin.id).map(({ user, reading, latest }) => [
        user.name,
        reading?.title,
        latest?.kind,
      ]),
    ).toEqual([
      ["Ada", undefined, undefined],
      ["Ben", "Emma", "added"],
      ["Cem", undefined, undefined],
    ]);
  });

  test("a household of one has none", async () => {
    const { db } = await copyOfLibrary();
    db.delete(member).where(eq(member.id, library.member.id)).run();
    expect(houseFaces(db, library.admin.id)).toEqual([]);
  });
});

describe("a member's page", () => {
  test("has what they read and finished, the latest first", async () => {
    const { db } = await copyOfLibrary();
    const { admin, member: ben, books } = library;
    db.insert(reading)
      .values({
        id: "later",
        userId: ben.id,
        bookId: books.momo,
        status: "read",
        startedOn: null,
        endedOn: "2026-12-24",
        rating: 4,
        createdAt: 1,
      })
      .run();
    const page = memberReading(db, admin.id, ben.id);
    expect(page?.user.name).toBe("Ben");
    expect(page?.reading.map(({ title }) => title)).toEqual(["Emma"]);
    expect(
      page?.finished.map(({ book, rating }) => [book.title, rating]),
    ).toEqual([
      ["Momo", 4],
      ["The Hobbit", null],
    ]);
  });

  test("is empty for who left the household", async () => {
    const { db } = await copyOfLibrary();
    expect(memberReading(db, library.admin.id, "gone")).toBeNull();
  });
});

test("the history of a book is who had it, the latest first", async () => {
  const { db } = await copyOfLibrary();
  expect(
    listLoans(db, "returned", { bookId: library.books.dune }).items.map(
      ({ contact, endedOn }) => [contact.name, endedOn],
    ),
  ).toEqual([["Lena", "2026-11-20"]]);
});

test("open loans stand under their person, the longest late first", async () => {
  const { db } = await copyOfLibrary();
  const [lena] = openLoans(db, "2026-12-28");
  const people = byPerson([
    {
      loan: { ...lena?.loan, contact: { id: "j", name: "Jonas" } },
      daysLate: 0,
    },
    { loan: { ...lena?.loan, contact: { id: "t", name: "Tom" } }, daysLate: 2 },
    {
      loan: { ...lena?.loan, contact: { id: "j", name: "Jonas" } },
      daysLate: 6,
    },
  ] as Parameters<typeof byPerson>[0]);

  expect(
    people.map(({ person, loans }) => [
      person.name,
      loans.map(({ daysLate }) => daysLate),
    ]),
  ).toEqual([
    ["Jonas", [0, 6]],
    ["Tom", [2]],
  ]);
});

test("a loan is found by its id, open and returned", async () => {
  const { db } = await copyOfLibrary();
  for (const list of ["lent", "borrowed", "returned"] as const) {
    const [item] = listLoans(db, list).items;
    expect(item).toBeDefined();
    expect(findLoan(db, item?.id ?? "")).toEqual(item);
  }
  expect(findLoan(db, "gone")).toBeUndefined();
});
