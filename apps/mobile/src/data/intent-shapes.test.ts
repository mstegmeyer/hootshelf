import { createTestApp } from "@hootshelf/server/test";
import { asc } from "drizzle-orm";
import { expect, test } from "vitest";
import type { Actor } from "./queue.ts";
import {
  editLoan,
  finishBook,
  lendCopy,
  logPageReached,
  logProgress,
  removeBooks,
  removeProgress,
  removeReadingGoal,
  returnLoan,
  setReadingGoal,
  setReadingStatus,
  setReview,
  undoFinishBook,
} from "./queue.ts";
import type { Intents } from "./queue-types.ts";
import { getMyReading } from "./reading.ts";
import { queuedChange } from "./schema.ts";
import { ok, pullInto, queueHousehold } from "./test/fixture.ts";

type Household = Omit<Awaited<ReturnType<typeof queueHousehold>>, "actor"> & {
  actor: Actor;
  /** Books made on the server before the samples: a finished one, a spare. */
  extra: { emma: string; spare: string; spareCopy: string };
};

// A change is stored as its intent and refs JSON and may wait through an app
// update, so what is stored has to stay readable. One sample per kind, made
// through the public queue functions; a new kind in `Intents` fails to
// compile until it has one.
const samples: Record<keyof Intents, (h: Household) => Promise<void>> = {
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
      startedOn: "2026-11-01",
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
};

const advice =
  "The stored shape of a queued change has changed. Changes queued by the " +
  "previous app version are still waiting in this shape, so a changed shape " +
  "needs either a step in `keptMigrations` (schema.ts) that rewrites waiting " +
  "rows, or `send` in sync.ts reading both shapes. If that is done, update " +
  "the snapshot with `vitest run -u`.";

test("every kind of queued change keeps the shape the last app version stored", async () => {
  const h = await queueHousehold(createTestApp());
  let next = 0;
  const actor = { userId: h.actor.userId, newId: () => `id-${++next}` };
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
  await pullInto(h.db, api);
  const run = {
    ...h,
    actor,
    extra: {
      emma: emma.id,
      spare: spare.id,
      spareCopy: spare.copies[0]?.id ?? "",
    },
  };

  for (const kind of Object.keys(samples) as (keyof Intents)[]) {
    await samples[kind](run);
  }

  const rows = h.db
    .select()
    .from(queuedChange)
    .orderBy(asc(queuedChange.seq))
    .all();
  expect(new Set(rows.map((row) => row.kind))).toEqual(
    new Set(Object.keys(samples)),
  );

  // Ids the server made are random; name them.
  const names: [string, string][] = [
    [h.admin.id, "user"],
    [h.lena, "lena"],
    [h.hobbitLoan, "hobbit-loan"],
    [run.extra.emma, "emma"],
    [run.extra.spare, "spare"],
    [run.extra.spareCopy, "copy-spare"],
    ...Object.entries(h.books).map(([n, id]): [string, string] => [id, n]),
    ...Object.entries(h.copies).map(([n, id]): [string, string] => [
      id,
      `copy-${n}`,
    ]),
  ];
  const stable = (value: unknown) => {
    let text = JSON.stringify(value, null, 2);
    for (const [id, name] of names) text = text.replaceAll(id, `<${name}>`);
    return text.replace(
      /"([a-z]*[iI]d|bookIds)": "?[0-9a-f]{8}-[0-9a-f-]{27}/g,
      (_, key) => `"${key}": "<server id>`,
    );
  };
  const text = `${rows
    .map(
      (row) =>
        `${row.kind}\n${stable({ intent: row.intent, refs: row.refs })}\n`,
    )
    .join("\n")}`;

  try {
    await expect(text).toMatchFileSnapshot("./__snapshots__/intent-shapes.txt");
  } catch (error) {
    throw new Error(
      `${advice}\n\n${error instanceof Error ? error.message : String(error)}`,
    );
  }
});
