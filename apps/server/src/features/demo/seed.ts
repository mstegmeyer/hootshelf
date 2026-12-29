import { randomUUID } from "node:crypto";
import { cp, readFile, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { and, eq } from "drizzle-orm";
import type { Auth } from "../../auth.ts";
import { demoFolder } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { book, bookFile, copy } from "../../db/schema.ts";
import type { Deps } from "../../deps.ts";
import { addBook } from "../books/add.ts";
import { saveCover } from "../books/covers.ts";
import { listGenres } from "../genres/service.ts";
import { lendCopy } from "../loans/service.ts";
import { createLocation } from "../locations/service.ts";
import { fileOf, saveMark } from "../marks/service.ts";
import { savePosition } from "../reading/positions.ts";
import { addProgress } from "../reading/progress.ts";
import {
  finish,
  readThroughs,
  setReview,
  setStatus,
} from "../reading/status.ts";
import { setGoal } from "../statistics/service.ts";
import {
  createUpload,
  createUploadOf,
  openUpload,
} from "../uploads/service.ts";
import { createUser } from "../users/service.ts";
import { putMark } from "../wishlist/marks.ts";
import { demoAccounts, demoPassword } from "./accounts.ts";
import { daysBetween, shiftDate } from "./dates.ts";
import { marks, readingPlaces } from "./ebook-places.ts";
import {
  abandoned,
  audiobooks,
  borrowed,
  borrowedFrom,
  type DemoBook,
  ebooks,
  finished,
  goals,
  householdToday,
  lent,
  libraryStarted,
  type Member,
  owned,
  type Place,
  readAs,
  reading,
  reviews,
  wanted,
  wished,
} from "./household.ts";

export async function createDemoAccounts(
  auth: Auth,
): Promise<Record<Member, string>> {
  const ids = {} as Record<Member, string>;
  for (const { member, ...account } of demoAccounts) {
    ids[member] = (
      await createUser(auth, { ...account, password: demoPassword })
    ).id;
  }
  return ids;
}

function createPlaces(db: Db): Record<Place, string> {
  const living = createLocation(db, { name: "Living room" });
  const bigShelf = createLocation(db, {
    name: "Big shelf",
    parentId: living.id,
  });
  const windowSill = createLocation(db, {
    name: "Window sill",
    parentId: living.id,
  });
  const study = createLocation(db, { name: "Study" });
  const bedroom = createLocation(db, { name: "Bedroom" });
  return {
    living: living.id,
    bigShelf: bigShelf.id,
    windowSill: windowSill.id,
    study: study.id,
    bedroom: bedroom.id,
  };
}

/** The book's audiobook file and its length, when it has one. */
function audiobookOf(db: Db, bookId: string) {
  const row = db
    .select({ fileId: bookFile.id, duration: book.duration })
    .from(bookFile)
    .innerJoin(book, eq(book.id, bookFile.bookId))
    .where(and(eq(bookFile.bookId, bookId), eq(bookFile.format, "audio")))
    .get();
  return row?.duration ? { fileId: row.fileId, duration: row.duration } : null;
}

function ebookOf(db: Db, bookId: string) {
  const file = fileOf(db, bookId, "epub");
  if (!file) throw new Error(`Demo book ${bookId} has no e-book`);
  return file.id;
}

/**
 * Fills an empty instance with the demo household, its dates moved so that
 * the household's day is `today`. Returns the printed books that want covers.
 */
export async function seedDemo(
  deps: Deps,
  today: string,
): Promise<{ bookId: string; isbn: string }[]> {
  const { db, auth, paths, clock } = deps;
  const people = await createDemoAccounts(auth);
  const places = createPlaces(db);
  const genres = new Map(listGenres(db).map((g) => [g.key, g.id]));
  const shift = daysBetween(householdToday, today);
  const date = (day: string) => shiftDate(day, shift);
  const bookIds = new Map<string, string>();
  const printed: { bookId: string; isbn: string }[] = [];

  const describe = (b: Omit<DemoBook, "place" | "format" | "added">) => ({
    title: b.title,
    authors: b.authors,
    pageCount: b.pages,
    publishedYear: b.year,
    language: b.language,
    isbns: [b.isbn],
    genreId: genres.get(b.genre),
    description: b.description,
    seriesName: b.series?.name,
    seriesPosition: b.series?.position,
  });

  // Books of the same day are added one millisecond after the other so the
  // Library keeps their order.
  let added = 0;
  const add = async (
    key: string,
    day: string,
    input: Parameters<typeof addBook>[2],
    by: Member = "mara",
  ) => {
    const at = Date.parse(`${date(day)}T00:00:00Z`) + added++;
    const bookId = await addBook(
      { ...deps, clock: { now: () => at } },
      people[by],
      input,
    );
    bookIds.set(key, bookId);
    return bookId;
  };
  const addCover = async (bookId: string, cover: string | undefined) => {
    if (!cover) return;
    const image = await readFile(join(demoFolder, "covers", cover));
    await saveCover(db, paths, bookId, image);
  };
  const idOf = (key: string) => {
    const id = bookIds.get(key);
    if (!id) throw new Error(`Demo book ${key} is not in the library`);
    return id;
  };

  for (const b of owned) {
    const bookId = await add(b.key, b.added ?? libraryStarted, {
      ...describe(b),
      copy: { locationId: places[b.place], format: b.format },
    });
    printed.push({ bookId, isbn: b.isbn });
  }
  printed.push({
    bookId: await add(borrowed.key, borrowedFrom.on, {
      ...describe(borrowed),
      borrowedFrom: { name: borrowedFrom.name },
      borrowedOn: date(borrowedFrom.on),
      borrowedDueOn: date(borrowedFrom.due),
    }),
    isbn: borrowed.isbn,
  });
  for (const wish of wished) {
    const bookId = await add(
      wish.key,
      wish.added,
      { ...describe(wish), wantToRead: true },
      wish.member,
    );
    printed.push({ bookId, isbn: wish.isbn });
    if (wish.takenBy) {
      const [own] = readThroughs(db, people[wish.member], bookId);
      if (!own) throw new Error(`Demo book ${wish.key} is on no wishlist`);
      putMark(db, clock, own.id, randomUUID(), people[wish.takenBy]);
    }
  }

  for (const entry of ebooks) {
    const { file, copy: place } = entry;
    const bytes = new Uint8Array(await readFile(join(demoFolder, file)));
    const uploadId = await createUploadOf(paths, clock, file, bytes);
    const opened = await openUpload(db, paths, uploadId);
    const epub = opened.kind === "ebook" ? opened.staged.epub : null;
    const bookId = await add(file, entry.added, {
      title: entry.title ?? epub?.title ?? file,
      authors: epub?.authors ?? [],
      language: epub?.language,
      publishedYear: entry.publishedYear,
      description: entry.description,
      genreId: genres.get(entry.genre),
      copy: place
        ? { locationId: places[place], format: "paperback" }
        : undefined,
      upload: uploadId,
    });
    await addCover(bookId, entry.cover);
  }

  for (const entry of audiobooks) {
    const source = join(demoFolder, entry.source);
    const uploadId = await createUpload(paths, clock);
    const stagedDir = join(paths.uploadsDir, uploadId);
    const info = await stat(source);
    await cp(
      source,
      info.isDirectory() ? stagedDir : join(stagedDir, basename(source)),
      { recursive: true },
    );
    if (entry.transcript) {
      await cp(
        join(demoFolder, entry.transcript),
        join(stagedDir, entry.transcript),
      );
    }
    const opened = await openUpload(db, paths, uploadId);
    if (opened.kind !== "audiobook") {
      throw new Error(`Demo audiobook ${entry.source} is not an audiobook`);
    }
    const { staged } = opened;
    const bookId = await add(entry.source, entry.added, {
      title: entry.title ?? staged.candidate.title,
      authors: entry.authors ?? staged.candidate.authors,
      language: entry.language,
      publishedYear:
        entry.publishedYear ?? staged.candidate.publishedYear ?? undefined,
      description: entry.description,
      genreId: genres.get(entry.genre),
      narrators: entry.narrators,
      upload: uploadId,
    });
    await addCover(bookId, entry.cover);
  }

  for (const member of Object.keys(finished) as Member[]) {
    for (const [key, day] of finished[member]) {
      finish(db, clock, people[member], idOf(key), { date: date(day) });
      const review = reviews[member][key];
      const format = readAs[member]?.[key];
      if (review || format) {
        setReview(db, people[member], idOf(key), {
          rating: review?.rating,
          note: review?.note,
          format,
        });
      }
    }
  }
  for (const { member, books, pages } of goals) {
    setGoal(db, people[member], Number(today.slice(0, 4)), { books, pages });
  }
  for (const r of reading) {
    setStatus(
      db,
      clock,
      people[r.member],
      idOf(r.book),
      "reading",
      date(r.since),
    );
    const listening = audiobookOf(db, idOf(r.book));
    const timeAt = (listened: number) => {
      if (!listening) throw new Error(`Demo book ${r.book} is no audiobook`);
      return Math.round(listened * listening.duration);
    };
    for (const [day, reached] of r.progress) {
      addProgress(db, clock, people[r.member], idOf(r.book), {
        date: date(day),
        ...("page" in reached
          ? { page: reached.page }
          : { time: timeAt(reached.listened) }),
      });
    }
    // The place the player saved last, so that "Continue listening" starts there.
    const last = r.progress.at(-1)?.[1];
    if (listening && last && "listened" in last) {
      const time = timeAt(last.listened);
      savePosition(
        db,
        people[r.member],
        listening.fileId,
        {
          locator: String(time),
          fraction: Math.min(1, time / listening.duration),
          reachedAt: clock.now(),
        },
        clock,
      );
    }
  }
  for (const { member, book: key, locator, fraction } of readingPlaces) {
    savePosition(
      db,
      people[member],
      ebookOf(db, idOf(key)),
      {
        locator: JSON.stringify(locator),
        fraction,
        reachedAt: clock.now(),
      },
      clock,
    );
  }
  for (const { member, book: key, colour, locator, note, shared } of marks) {
    saveMark(db, people[member], randomUUID(), {
      bookId: idOf(key),
      format: "epub",
      kind: colour ? "highlight" : "bookmark",
      colour,
      note,
      shared,
      locator: JSON.stringify(locator),
    });
  }
  for (const w of wanted) {
    setStatus(db, clock, people[w.member], idOf(w.book), "want", null);
  }
  for (const a of abandoned) {
    setStatus(
      db,
      clock,
      people[a.member],
      idOf(a.book),
      "abandoned",
      date(a.on),
    );
  }
  for (const l of lent) {
    const owner = db
      .select({ id: copy.id })
      .from(copy)
      .where(eq(copy.bookId, idOf(l.book)))
      .get();
    if (!owner) throw new Error(`Demo book ${l.book} has no copy to lend`);
    lendCopy(db, owner.id, {
      contact: { name: l.to },
      startedOn: date(l.on),
      dueOn: date(l.due),
    });
  }
  return printed;
}
