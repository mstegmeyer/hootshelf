// One sample of every kind of queued change, for the tests that go through
// all of them.
import type { Actor } from "../queue.ts";
import {
  editLoan,
  finishBook,
  lendCopy,
  logPageReached,
  logProgress,
  moveCopies,
  moveWanted,
  putMark,
  removeBooks,
  removeMark,
  removeProgress,
  removeReadingGoal,
  returnLoan,
  setReadingGoal,
  setReadingStatus,
  setReview,
  undoFinishBook,
} from "../queue.ts";
import type { Intents } from "../queue-types.ts";
import { getMyReading } from "../reading.ts";
import { queuedChange } from "../schema.ts";
import { ok, pullInto, queueHousehold, type TestServer } from "./fixture.ts";

type Household = Omit<Awaited<ReturnType<typeof queueHousehold>>, "actor"> & {
  actor: Actor;
  /** Made on the server before the samples: a finished book, a spare, a place, two wanted books. */
  extra: {
    emma: string;
    spare: string;
    spareCopy: string;
    shelf: string;
    wanted: string;
    wantedLater: string;
  };
};

const markLocator = JSON.stringify({
  href: "one.xhtml",
  type: "application/xhtml+xml",
  locations: { progression: 0 },
  text: { before: "", highlight: "The ferry left", after: "" },
});

// A change is stored as its intent and refs JSON and may wait through an app
// update, so what is stored has to stay readable. One sample per kind, made
// through the public queue functions; a new kind in `Intents` fails to
// compile until it has one.
export const samples: Record<keyof Intents, (h: Household) => Promise<void>> = {
  status: async (h) => {
    setReadingStatus(h.db, h.actor, {
      bookId: h.books.momo,
      status: "reading",
      date: "2026-11-20",
    });
  },
  progress: async (h) => {
    logProgress(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-20",
      page: 250,
    });
    logProgress(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-20",
      time: 3_600_000,
      duration: 36_000_000,
    });
    // The reader's entry, marked `automatic`.
    logPageReached(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-21",
      page: 300,
    });
  },
  finish: async (h) => {
    finishBook(h.db, h.actor, {
      bookId: h.books.hobbit,
      date: "2026-11-21",
      pageCount: 310,
    });
    finishBook(h.db, h.actor, { bookId: h.books.letters, date: null });
  },
  reopen: async (h) => {
    const readingId = getMyReading(h.db, h.admin.id, h.extra.emma)?.current?.id;
    if (!readingId) throw new Error("the finished reading was not pulled");
    undoFinishBook(h.db, h.actor, {
      bookId: h.extra.emma,
      readingId,
      undo: { kind: "reopen", status: "reading" },
    });
  },
  review: async (h) => {
    const readingId = finishBook(h.db, h.actor, {
      bookId: h.books.dune,
      date: "2026-11-22",
    });
    setReview(h.db, h.actor, {
      bookId: h.books.dune,
      readingId,
      rating: 4,
      note: "Sand",
    });
  },
  lend: async (h) => {
    lendCopy(h.db, h.actor, {
      copyId: h.copies.momo,
      contact: { id: h.lena },
      startedOn: "2026-11-20",
      note: "With the bookmark",
    });
    lendCopy(h.db, h.actor, {
      copyId: h.copies.dune,
      contact: { name: "Nina" },
      startedOn: "2026-11-20",
      dueOn: "2026-12-20",
    });
  },
  editLoan: async (h) => {
    editLoan(h.db, h.actor, {
      loanId: h.hobbitLoan,
      contact: { name: "Nina" },
      dueOn: "2026-12-01",
      note: "Signed copy",
    });
  },
  return: async (h) => {
    returnLoan(h.db, h.actor, { loanId: h.hobbitLoan, endedOn: "2026-11-15" });
  },
  // No queue function makes one any more ("My edition has N pages" is gone),
  // but a phone may still hold one an earlier app version queued, with the
  // page logged on top of it.
  pageCount: async (h) => {
    h.db
      .insert(queuedChange)
      .values({
        kind: "pageCount",
        intent: { bookId: h.books.momo, pageCount: 50 },
        tables: ["book"],
        refs: { bookId: h.books.momo, title: "Momo" },
        userId: h.admin.id,
        state: "waiting",
        queuedAt: Date.now(),
        attempts: 0,
        failures: 0,
        sending: false,
      })
      .run();
    logProgress(h.db, h.actor, {
      bookId: h.books.momo,
      date: "2026-11-20",
      page: 50,
    });
  },
  remove: async (h) => {
    removeBooks(h.db, h.actor, {
      bookIds: [h.extra.spare],
      only: {
        copyIds: [h.extra.spareCopy],
        files: [{ id: "spare-file", createdAt: 1 }],
      },
    });
  },
  goal: async (h) => {
    setReadingGoal(h.db, h.actor, { year: 2027, books: 24, pages: 8000 });
    removeReadingGoal(h.db, h.actor, { year: 2026 });
  },
  removeProgress: async (h) => {
    // Dune's entry on page 100, which the server has.
    const entry = getMyReading(
      h.db,
      h.admin.id,
      h.books.dune,
    )?.current?.entries.find((e) => e.page === 100);
    if (!entry) throw new Error("the entry was not pulled");
    removeProgress(h.db, h.actor, {
      bookId: h.books.dune,
      progressId: entry.id,
    });
  },
  markPut: async (h) => {
    putMark(h.db, h.actor, {
      bookId: h.books.momo,
      format: "epub",
      locator: markLocator,
      note: "Here",
    });
  },
  markDelete: async (h) => {
    const id = putMark(h.db, h.actor, {
      bookId: h.books.momo,
      format: "epub",
      locator: markLocator,
    });
    removeMark(h.db, h.actor, { id });
  },
  moveCopy: async (h) => {
    moveCopies(h.db, h.actor, [
      { copyId: h.copies.letters, locationId: h.extra.shelf },
      { copyId: h.copies.momo, locationId: null },
    ]);
  },
  wantPlace: async (h) => {
    moveWanted(h.db, h.actor, {
      bookId: h.extra.wanted,
      beside: { before: h.extra.wantedLater },
    });
  },
};

/** The queue's household with what the samples change besides, pulled. */
export async function sampleHousehold(server: TestServer): Promise<Household> {
  const h = await queueHousehold(server);
  const { api } = h.admin;
  const add = (title: string) =>
    ok(
      api.books.$post({
        json: { title, authors: [], pageCount: 400, copy: {} },
      }),
    );
  const emma = await add("Emma");
  const spare = await add("Spare");
  await ok(
    api.reading.books[":bookId"].$put({
      param: { bookId: emma.id },
      json: { status: "reading", date: "2026-11-01" },
    }),
  );
  await ok(
    api.reading.books[":bookId"].finish.$post({
      param: { bookId: emma.id },
      json: { date: "2026-11-10" },
    }),
  );
  const shelf = await ok(api.locations.$post({ json: { name: "Shelf A" } }));
  const want = async (title: string) => {
    const { id } = await add(title);
    await ok(
      api.reading.books[":bookId"].$put({
        param: { bookId: id },
        json: { status: "want", date: "2026-11-01" },
      }),
    );
    return id;
  };
  const wanted = await want("Wanted");
  const wantedLater = await want("Wanted later");
  await pullInto(h.db, api);
  return {
    ...h,
    extra: {
      emma: emma.id,
      spare: spare.id,
      spareCopy: spare.copies[0]?.id ?? "",
      shelf: shelf.id,
      wanted,
      wantedLater,
    },
  };
}
