import { randomUUID } from "node:crypto";
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { and, asc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { ApiError, fsErrorCode } from "../../api/errors.ts";
import type { Clock } from "../../clock.ts";
import type { Catalogues, Paths } from "../../config.ts";
import type { Db, DbOrTx } from "../../db/client.ts";
import { book, bookIdentifier, reading } from "../../db/schema.ts";
import type { Deps } from "../../deps.ts";
import { storeCoverFromUrl } from "../books/covers.ts";
import { findBook } from "../books/find.ts";
import {
  booksByTitleAndAuthor,
  createMatcher,
  describeMatches,
  type Match,
  type MatchReason,
  sameTitleAndAuthor,
  titleAndAuthorKey,
} from "../books/matches.ts";
import { createBook, type ReadingStatus, unique } from "../books/service.ts";
import { resolveCatalogues } from "../catalogues/service.ts";
import { inTurn } from "../files/turns.ts";
import { withGuesses } from "../metadata/guesses.ts";
import { lookupIsbn, searchBooks } from "../metadata/service.ts";
import type { Candidate, SourceName } from "../metadata/source.ts";
import { type ImportSource, type ParsedRow, parseReadingCsv } from "./parse.ts";

const sessionTtlMs = 24 * 60 * 60 * 1000;
const defaultLookupBatch = 10;
const maxLookupBatch = 25;
const lookupDelayMs = 200;
const coversAtOnce = 4;
/** How long the rows of an import may hold up other requests at a time. */
const partMs = 50;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const lookupStates = [
  "skipped",
  "pending",
  "found",
  "not_found",
] as const;
export type LookupState = (typeof lookupStates)[number];

export type ImportMatch = {
  bookId: string;
  title: string;
  authors: string[];
  isbns: string[];
  coverUrl: string | null;
  thumbnailUrl: string | null;
  reason: MatchReason;
  alreadyImported: boolean;
};

export type ImportCandidate = {
  isbn13: string | null;
  title: string;
  subtitle: string | null;
  authors: string[];
  description: string | null;
  pageCount: number | null;
  publishedYear: number | null;
  language: string | null;
  coverUrl: string | null;
  coverPreviewUrl: string | null;
  sources: SourceName[];
  genreId: string | null;
  series: { id: string | null; name: string; position: number | null } | null;
};

export type ReadingImportRow = ParsedRow & {
  index: number;
  match: ImportMatch | null;
  candidate: ImportCandidate | null;
  lookupState: LookupState;
};

type StoredSession = {
  id: string;
  userId: string;
  source: ImportSource;
  createdAt: number;
  rows: ReadingImportRow[];
  skippedRows?: number;
  skippedLines?: number[];
};

export type ReadingImportPreview = {
  id: string;
  source: ImportSource;
  createdAt: number;
  rows: ReadingImportRow[];
  skippedRows: number;
  skippedLines: number[];
  pendingLookups: number;
};

export type ApplyRowDecision = {
  index: number;
  action: "skip" | "match" | "create";
  bookId?: string;
  /** With "create": not the library's book of the same title. */
  isNew?: boolean;
};

export type ApplyResult = {
  createdBooks: number;
  createdReadings: number;
  skipped: number;
};

const sessionNotFound = () =>
  new ApiError(404, "not_found", "Import preview not found");

const unavailableError = () =>
  new ApiError(
    502,
    "metadata_unavailable",
    "No metadata source could be reached",
  );

function sessionPath(paths: Paths, id: string) {
  if (!uuidPattern.test(id)) throw sessionNotFound();
  return join(paths.readingImportsDir, `${id}.json`);
}

async function writeSession(paths: Paths, session: StoredSession) {
  await mkdir(paths.readingImportsDir, { recursive: true });
  const target = sessionPath(paths, session.id);
  const tmp = `${target}.${randomUUID()}.tmp`;
  await writeFile(tmp, JSON.stringify(session), "utf8");
  await rename(tmp, target);
}

async function readSession(
  paths: Paths,
  id: string,
  userId: string,
): Promise<StoredSession> {
  const path = sessionPath(paths, id);
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch (error) {
    if (fsErrorCode(error) === "ENOENT") throw sessionNotFound();
    throw error;
  }
  const session = JSON.parse(raw) as StoredSession;
  if (session.userId !== userId) throw sessionNotFound();
  return session;
}

async function pruneExpiredSessions(paths: Paths, now: number) {
  const entries = await readdir(paths.readingImportsDir).catch(() => []);
  for (const name of entries) {
    if (!name.endsWith(".json")) continue;
    const full = join(paths.readingImportsDir, name);
    try {
      const parsed = JSON.parse(await readFile(full, "utf8")) as {
        createdAt?: number;
      };
      if (
        typeof parsed.createdAt === "number" &&
        now - parsed.createdAt > sessionTtlMs
      ) {
        await rm(full, { force: true });
      }
    } catch {
      await rm(full, { force: true }).catch(() => undefined);
    }
  }
}

function toPreview(session: StoredSession): ReadingImportPreview {
  return {
    id: session.id,
    source: session.source,
    createdAt: session.createdAt,
    rows: session.rows.map((row) => ({
      ...row,
      unreadable: row.unreadable ?? [],
    })),
    skippedRows: session.skippedRows ?? 0,
    skippedLines: session.skippedLines ?? [],
    pendingLookups: pendingOf(session.rows),
  };
}

const pendingOf = (rows: ReadingImportRow[]) =>
  rows.filter((r) => r.lookupState === "pending").length;

/** Whether the user already has a reading entry with the same book, status and end date. */
function hasReadingEntry(
  db: DbOrTx,
  userId: string,
  bookId: string,
  status: ReadingStatus,
  endedOn: string | null,
): boolean {
  return (
    db
      .select({ id: reading.id })
      .from(reading)
      .where(
        and(
          eq(reading.userId, userId),
          eq(reading.bookId, bookId),
          eq(reading.status, status),
          endedOn === null
            ? isNull(reading.endedOn)
            : eq(reading.endedOn, endedOn),
        ),
      )
      .get() !== undefined
  );
}

/**
 * The match that a row may be joined to unasked. A title that is only the same
 * without its brackets, such as "(Band 2)", is none: the preview would choose
 * it, and a book the user wants to add would not be created.
 */
const sureMatch = (
  matches: Match[],
  wanted: { title: string; authors: string[] },
) =>
  matches.find(
    ({ reason, book }) => reason === "isbn" || sameTitleAndAuthor(book, wanted),
  );

function toImportMatch(
  db: Db,
  userId: string,
  found: Match | undefined,
  status: ReadingStatus,
  endedOn: string | null,
): ImportMatch | null {
  if (!found) return null;
  return {
    bookId: found.book.id,
    title: found.book.title,
    authors: found.book.authors,
    isbns: found.book.isbns,
    coverUrl: found.book.coverUrl,
    thumbnailUrl: found.book.thumbnailUrl,
    reason: found.reason,
    alreadyImported: hasReadingEntry(
      db,
      userId,
      found.book.id,
      status,
      endedOn,
    ),
  };
}

/** Goes through the items in parts, between which other requests get their turn. */
async function inParts<T>(items: T[], handle: (part: Iterable<T>) => void) {
  let next = 0;
  function* part() {
    const start = performance.now();
    do yield items[next++] as T;
    while (next < items.length && performance.now() - start < partMs);
  }
  while (next < items.length) {
    handle(part());
    await setImmediate();
  }
}

async function buildInitialRows(
  db: Db,
  userId: string,
  parsedRows: ParsedRow[],
): Promise<ReadingImportRow[]> {
  const byTitle = booksByTitleAndAuthor(db);
  const rows: ReadingImportRow[] = [];
  await inParts(parsedRows, (part) => {
    for (const row of part) {
      const withIsbn = findExistingBookByIsbns(db, row.isbns);
      const bookId = withIsbn ?? byTitle.get(titleAndAuthorKey(row) ?? "");
      const reason: MatchReason = withIsbn ? "isbn" : "title_author";
      const [found] = describeMatches(
        db,
        userId,
        new Map(bookId ? [[bookId, reason]] : []),
      );
      const matched = toImportMatch(db, userId, found, row.status, row.endedOn);
      rows.push({
        ...row,
        index: rows.length,
        match: matched,
        candidate: null,
        lookupState: matched ? "skipped" : "pending",
      });
    }
  });
  return rows;
}

/**
 * Parses a Goodreads or StoryGraph CSV, matches against the library without
 * writing any database rows, and stores a resumable preview session on disk.
 */
export async function createReadingImport(
  { db, paths, clock }: Pick<Deps, "db" | "paths" | "clock">,
  userId: string,
  csv: string,
): Promise<ReadingImportPreview> {
  const parsed = parseReadingCsv(csv);
  const rows = await buildInitialRows(db, userId, parsed.rows);
  const session: StoredSession = {
    id: randomUUID(),
    userId,
    source: parsed.source,
    createdAt: clock.now(),
    rows,
    skippedRows: parsed.skippedLines.length,
    skippedLines: parsed.skippedLines,
  };
  await pruneExpiredSessions(paths, clock.now());
  await writeSession(paths, session);
  return toPreview(session);
}

/** Reads an existing preview session so a client can resume it. */
export async function getReadingImport(
  paths: Paths,
  userId: string,
  id: string,
): Promise<ReadingImportPreview> {
  const session = await readSession(paths, id, userId);
  return toPreview(session);
}

/** Removes a stored preview session. */
export async function deleteReadingImport(
  paths: Paths,
  userId: string,
  id: string,
): Promise<void> {
  await inTurn("reading-import", async () => {
    await readSession(paths, id, userId);
    await rm(sessionPath(paths, id), { force: true });
  });
}

function isLocalCatalogues(catalogues: Catalogues): boolean {
  const urls = [
    catalogues.openLibrary,
    catalogues.googleBooks,
    catalogues.dnb,
    catalogues.bnf,
    catalogues.bne,
  ];
  return urls.every((raw) => {
    try {
      const host = new URL(raw).hostname;
      return host === "127.0.0.1" || host === "localhost" || host === "::1";
    } catch {
      return false;
    }
  });
}

const pause = (ms: number) =>
  ms > 0
    ? new Promise<void>((resolve) => setTimeout(resolve, ms))
    : Promise.resolve();

async function lookupRowInCatalogues(
  catalogues: Catalogues,
  row: ReadingImportRow,
  isbnCache: Map<string, Candidate | "not_found">,
): Promise<Candidate | "not_found" | "unavailable"> {
  for (const isbn13 of row.isbns) {
    const cached = isbnCache.get(isbn13);
    if (cached !== undefined) {
      if (cached !== "not_found") return cached;
      continue;
    }
    const found = await lookupIsbn(catalogues, isbn13);
    if (found === "unavailable") return "unavailable";
    isbnCache.set(isbn13, found);
    if (found !== "not_found") return found;
  }

  const query = [row.title, row.authors[0]].filter(Boolean).join(" ").trim();
  if (!query) return "not_found";
  const results = await searchBooks(catalogues, query);
  if (results === "unavailable") return "unavailable";
  const matched = results.find((candidate) =>
    sameTitleAndAuthor(candidate, { title: row.title, authors: row.authors }),
  );
  return matched ?? "not_found";
}

function attachCandidateToRow(
  db: Db,
  userId: string,
  row: ReadingImportRow,
  found: Candidate,
): ReadingImportRow {
  const match = createMatcher(db, userId);
  const enriched = withGuesses(db, match, found);
  const bestMatch = toImportMatch(
    db,
    userId,
    sureMatch(enriched.matches, found),
    row.status,
    row.endedOn,
  );
  const candidate: ImportCandidate = {
    isbn13: enriched.isbn13,
    title: enriched.title,
    subtitle: enriched.subtitle,
    authors: enriched.authors,
    description: enriched.description,
    pageCount: enriched.pageCount,
    publishedYear: enriched.publishedYear,
    language: enriched.language,
    coverUrl: enriched.coverUrl,
    coverPreviewUrl: enriched.coverPreviewUrl,
    sources: enriched.sources,
    genreId: enriched.genreId,
    series: enriched.series,
  };
  return {
    ...row,
    match: bestMatch ?? row.match,
    candidate,
    lookupState: "found",
  };
}

/**
 * Looks up the next batch of pending rows in the configured catalogues,
 * rate-limited between requests, and persists progress so large imports can
 * resume after pauses or transient failures.
 */
export async function lookupReadingImportBatch(
  { db, paths, config }: Pick<Deps, "db" | "paths" | "config">,
  userId: string,
  id: string,
  requestedLimit = defaultLookupBatch,
): Promise<{
  id: string;
  updatedRows: ReadingImportRow[];
  pendingLookups: number;
}> {
  const limit = Math.min(maxLookupBatch, Math.max(1, requestedLimit));
  const session = await readSession(paths, id, userId);
  const catalogues = resolveCatalogues(db, config.catalogues);
  const delay = isLocalCatalogues(catalogues) ? 0 : lookupDelayMs;

  const pending = session.rows
    .filter((row) => row.lookupState === "pending")
    .slice(0, limit);

  if (pending.length === 0) {
    return { id: session.id, updatedRows: [], pendingLookups: 0 };
  }

  const isbnCache = new Map<string, Candidate | "not_found">();
  const updated = new Map<number, ReadingImportRow>();
  // The catalogues take long: rows that were brought in meanwhile stay gone.
  const save = () =>
    inTurn("reading-import", async () => {
      const current = await readSession(paths, id, userId);
      current.rows = current.rows.map((row) => updated.get(row.index) ?? row);
      await writeSession(paths, current);
      return current.rows;
    });

  for (const [i, row] of pending.entries()) {
    if (i > 0) await pause(delay);

    const result = await lookupRowInCatalogues(catalogues, row, isbnCache);
    if (result === "unavailable") {
      // Save whatever succeeded before failing so the client can resume here.
      if (updated.size > 0) await save();
      throw unavailableError();
    }

    updated.set(
      row.index,
      result === "not_found"
        ? { ...row, lookupState: "not_found" }
        : attachCandidateToRow(db, userId, row, result),
    );
  }

  const rows = await save();
  return {
    id: session.id,
    updatedRows: rows.filter((row) => updated.has(row.index)),
    pendingLookups: pendingOf(rows),
  };
}

/**
 * Picks the `createdAt` of an imported reading row, which decides where it
 * sits in the book's history (the latest row is the book's status). The row
 * goes below every earlier row of the book whose own date (`endedOn`, else
 * `startedOn`) is the same or later, and never above the book's `reading` or
 * `want` row, so an old "read" row cannot take a book out of Currently
 * reading. A row without dates goes below the current row, the latest one.
 * Rows of the same import (`importedIds`) only count as later when their date
 * is strictly later, so rows keep the CSV's order. Making room moves the rows
 * from that place up by one millisecond, which keeps their order.
 */
function importedCreatedAt(
  db: DbOrTx,
  clock: Clock,
  userId: string,
  bookId: string,
  row: { startedOn: string | null; endedOn: string | null },
  importedIds: ReadonlySet<string>,
) {
  const ownDate = row.endedOn ?? row.startedOn;
  const existing = db
    .select({
      id: reading.id,
      status: reading.status,
      date: sql<
        string | null
      >`coalesce(${reading.endedOn}, ${reading.startedOn})`,
      createdAt: reading.createdAt,
    })
    .from(reading)
    .where(and(eq(reading.userId, userId), eq(reading.bookId, bookId)))
    .orderBy(asc(reading.createdAt), asc(reading.id))
    .all();

  const before = existing.filter((r) => !importedIds.has(r.id));
  const current = (r: (typeof existing)[number]) =>
    r.status === "reading" || r.status === "want";
  const latestBefore = before.at(-1);
  const first = existing.find((r) => {
    if (!importedIds.has(r.id) && current(r)) return true;
    if (ownDate === null) return r === latestBefore;
    if (r.date === null) return false;
    return importedIds.has(r.id) ? r.date > ownDate : r.date >= ownDate;
  });
  if (!first) {
    const latest = existing.at(-1);
    return Math.max(clock.now(), (latest?.createdAt ?? 0) + 1);
  }

  db.update(reading)
    .set({
      createdAt: sql`${reading.createdAt} + 1`,
      // Moving a row in the history is not an edit of it.
      updatedAt: sql`${reading.updatedAt}`,
    })
    .where(
      and(
        eq(reading.userId, userId),
        eq(reading.bookId, bookId),
        gte(reading.createdAt, first.createdAt),
      ),
    )
    .run();
  return first.createdAt;
}

function findExistingBookByIsbns(
  db: DbOrTx,
  isbns: string[],
): string | undefined {
  if (isbns.length === 0) return undefined;
  return db
    .select({ bookId: bookIdentifier.bookId })
    .from(bookIdentifier)
    .where(inArray(bookIdentifier.isbn13, isbns))
    .get()?.bookId;
}

async function applyDecisions(
  db: Db,
  clock: Clock,
  userId: string,
  session: StoredSession,
  decisions: ApplyRowDecision[],
): Promise<{
  result: ApplyResult;
  coversToFetch: Array<{ bookId: string; coverUrl: string }>;
}> {
  const rowsByIndex = new Map(session.rows.map((row) => [row.index, row]));
  const seenIndices = new Set<number>();
  for (const decision of decisions) {
    if (!rowsByIndex.has(decision.index) || seenIndices.has(decision.index)) {
      throw new ApiError(
        400,
        "validation_failed",
        `Invalid or duplicate row index ${decision.index}`,
      );
    }
    seenIndices.add(decision.index);
    if (decision.action === "match" && !decision.bookId) {
      throw new ApiError(
        400,
        "validation_failed",
        `Row ${decision.index} requires a bookId when action is "match"`,
      );
    }
    if (decision.action === "match") findBook(db, decision.bookId as string);
  }

  let createdBooks = 0;
  let createdReadings = 0;
  // Rows this import created, so that they keep the order of the file.
  const importedIds = new Set<string>();
  let skipped = 0;
  const coversToFetch: Array<{ bookId: string; coverUrl: string }> = [];

  const libraryByTitle = booksByTitleAndAuthor(db);
  // Also those of a first try that stopped half way.
  const madeSincePreview = booksByTitleAndAuthor(db, session.createdAt);
  const createdByIsbn = new Map<string, string>();
  const createdByTitle = new Map<string, string>();
  // Someone may have removed a book since the part of the import that found it.
  const isInLibrary = (id: string | undefined) =>
    id !== undefined &&
    db.select({ id: book.id }).from(book).where(eq(book.id, id)).get() !==
      undefined;

  const applyPart = (part: Iterable<ApplyRowDecision>) => {
    for (const decision of part) {
      if (decision.action === "skip") {
        skipped += 1;
        continue;
      }

      const row = rowsByIndex.get(decision.index);
      if (!row) continue;

      let bookId: string;

      if (decision.action === "match") {
        const targetId = decision.bookId as string;
        findBook(db, targetId);
        bookId = targetId;
      } else {
        const candidate = row.candidate;
        const allIsbns = unique([
          ...row.isbns,
          ...(candidate?.isbn13 ? [candidate.isbn13] : []),
        ]);
        const title = candidate?.title || row.title;
        const authors =
          candidate && candidate.authors.length > 0
            ? candidate.authors
            : row.authors;

        // Reuse a book created earlier in this import or already in the library.
        // Only a row without any ISBN is matched with the library by title and
        // author, so applying the same file again does not create its book twice.
        const key = titleAndAuthorKey({ title, authors }) ?? "";
        const known = [
          ...allIsbns.map((isbn) => createdByIsbn.get(isbn)),
          createdByTitle.get(key),
          allIsbns.length > 0
            ? findExistingBookByIsbns(db, allIsbns)
            : (decision.isNew ? madeSincePreview : libraryByTitle).get(key),
        ].find(isInLibrary);

        if (known !== undefined) {
          bookId = known;
        } else {
          // By name: the series found by the lookup may be gone by now.
          const seriesInput = candidate?.series
            ? {
                seriesName: candidate.series.name,
                seriesPosition: candidate.series.position,
              }
            : {};

          bookId = createBook(
            db,
            userId,
            {
              title,
              subtitle: candidate?.subtitle ?? null,
              authors,
              description: candidate?.description ?? null,
              pageCount: candidate?.pageCount ?? row.pageCount,
              publishedYear: candidate?.publishedYear ?? row.publishedYear,
              language: candidate?.language ?? null,
              genreId: candidate?.genreId ?? null,
              ...seriesInput,
              isbns: allIsbns,
              sources: candidate?.sources ?? [],
            },
            clock,
          );
          createdBooks += 1;
          for (const isbn of allIsbns) createdByIsbn.set(isbn, bookId);
          if (key) createdByTitle.set(key, bookId);
          if (candidate?.coverUrl) {
            coversToFetch.push({ bookId, coverUrl: candidate.coverUrl });
          }
        }
      }

      if (hasReadingEntry(db, userId, bookId, row.status, row.endedOn)) {
        skipped += 1;
        continue;
      }

      const canReview = row.status === "read" || row.status === "abandoned";
      const createdAt = importedCreatedAt(
        db,
        clock,
        userId,
        bookId,
        row,
        importedIds,
      );
      const inserted = db
        .insert(reading)
        .values({
          userId,
          bookId,
          status: row.status,
          startedOn: row.startedOn,
          endedOn: row.endedOn,
          rating: canReview ? row.rating : null,
          note: canReview ? row.note : null,
          createdAt,
          updatedAt: clock.now(),
        })
        .returning({ id: reading.id })
        .get();
      importedIds.add(inserted.id);
      createdReadings += 1;
    }
  };
  await inParts(decisions, (part) => db.transaction(() => applyPart(part)));

  return {
    result: { createdBooks, createdReadings, skipped },
    coversToFetch,
  };
}

async function storeCovers(
  db: Db,
  paths: Paths,
  catalogues: Catalogues,
  covers: { bookId: string; coverUrl: string }[],
) {
  const waiting = covers.values();
  const storeWaiting = async () => {
    for (const { bookId, coverUrl } of waiting) {
      await storeCoverFromUrl(db, paths, catalogues, bookId, coverUrl);
    }
  };
  await Promise.all(Array.from({ length: coversAtOnce }, storeWaiting));
}

const coverDownloads = new Set<Promise<void>>();

/** Resolves once the imports applied so far have stored their covers. */
export async function importCoversStored() {
  await Promise.all(coverDownloads);
}

/**
 * Applies the user's confirmed row decisions (never creating copies) and
 * removes the preview, or leaves in it only the rows in `keep`. The rows are
 * written in parts, each in a transaction:
 * when one fails, the preview stays and applying it again goes on after the
 * parts before. Imports take turns, so that none misses the books another is
 * creating. The covers of the new books are downloaded afterwards, without the
 * answer waiting for them: many take longer than a proxy waits, and the import
 * would look failed (see `importCoversStored`).
 */
export async function applyReadingImport(
  { db, paths, clock, config }: Pick<Deps, "db" | "paths" | "clock" | "config">,
  userId: string,
  id: string,
  decisions: ApplyRowDecision[],
  keep: number[] = [],
): Promise<ApplyResult> {
  const { result, coversToFetch } = await inTurn("reading-import", async () => {
    const session = await readSession(paths, id, userId);
    const staying = new Set(keep);
    const rows = session.rows.filter((row) => staying.has(row.index));
    if (rows.length < staying.size) {
      throw new ApiError(
        400,
        "validation_failed",
        "A row to keep is not in the preview",
      );
    }
    const applied = await applyDecisions(db, clock, userId, session, decisions);
    // What is gone is applied once: a second apply answers 404, or 400.
    if (rows.length === 0) await rm(sessionPath(paths, id), { force: true });
    else await writeSession(paths, { ...session, rows });
    return applied;
  });

  if (coversToFetch.length > 0) {
    const catalogues = resolveCatalogues(db, config.catalogues);
    const download = storeCovers(db, paths, catalogues, coversToFetch).finally(
      () => coverDownloads.delete(download),
    );
    coverDownloads.add(download);
  }

  return result;
}
