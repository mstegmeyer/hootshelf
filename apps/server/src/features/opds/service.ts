import { fold } from "@hootshelf/core";
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  inArray,
  max,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import { decodeCursor, toPage } from "../../api/pagination.ts";
import type { Db } from "../../db/client.ts";
import {
  book,
  bookFile,
  ebookFormats,
  genre,
  reading,
} from "../../db/schema.ts";
import { coverUrls } from "../books/covers.ts";
import { searchCondition } from "../books/service.ts";
import { mediaTypes } from "../files/service.ts";
import type { AcquisitionEntry } from "./xml.ts";

export const defaultOpdsLimit = 50;
export const maxOpdsLimit = 100;

const hasEbook = exists(
  sql`(select 1 from ${bookFile} where ${bookFile.bookId} = ${book.id} and ${inArray(bookFile.format, [...ebookFormats])})`,
);

const currentReadingStatus = (userId: string) =>
  sql`(select ${reading.status} from ${reading} where ${reading.userId} = ${userId} and ${reading.bookId} = ${book.id} order by ${reading.createdAt} desc, ${reading.id} desc limit 1)`;

const builtInGenreNames: Record<string, string> = {
  novel: "Novel",
  crime: "Crime",
  thriller: "Thriller",
  fantasy: "Fantasy",
  "science-fiction": "Science fiction",
  "historical-novel": "Historical novel",
  romance: "Romance",
  horror: "Horror",
  humour: "Humour",
  classic: "Classic",
  "childrens-book": "Children's book",
  "young-adult": "Young adult",
  comic: "Comic & graphic novel",
  "poetry-drama": "Poetry & drama",
  "non-fiction": "Non-fiction",
  biography: "Biography",
  history: "History",
  "politics-society": "Politics & society",
  "science-nature": "Science & nature",
  guide: "Guide & self-help",
  cookbook: "Cookbook",
  "travel-guide": "Travel guide",
  "art-photography": "Art & photography",
  reference: "Reference",
};

const genreDisplayName = (row: { key: string | null; name: string | null }) =>
  row.name ?? (row.key ? (builtInGenreNames[row.key] ?? row.key) : "Genre");

const ebookSelect = {
  id: book.id,
  title: book.title,
  authors: book.authors,
  description: book.description,
  language: book.language,
  publishedYear: book.publishedYear,
  coverPath: book.coverPath,
  foldedTitle: book.foldedTitle,
  createdAt: book.createdAt,
  updatedAt: book.updatedAt,
};

type EbookRow = {
  id: string;
  title: string;
  authors: string[];
  description: string | null;
  language: string | null;
  publishedYear: number | null;
  coverPath: string | null;
  foldedTitle: string;
  createdAt: number;
  updatedAt: number;
};

type PageOptions = { cursor?: string; limit: number };

function toAcquisitionEntries(db: Db, rows: EbookRow[]): AcquisitionEntry[] {
  if (rows.length === 0) return [];
  const bookIds = rows.map((r) => r.id);
  const files = db
    .select({
      id: bookFile.id,
      bookId: bookFile.bookId,
      format: bookFile.format,
    })
    .from(bookFile)
    .where(
      and(
        inArray(bookFile.bookId, bookIds),
        inArray(bookFile.format, [...ebookFormats]),
      ),
    )
    .all();

  const filesByBook = new Map<
    string,
    { id: string; format: "epub" | "pdf" }[]
  >();
  for (const f of files) {
    if (f.format !== "epub" && f.format !== "pdf") continue;
    const list = filesByBook.get(f.bookId);
    if (list) list.push({ id: f.id, format: f.format });
    else filesByBook.set(f.bookId, [{ id: f.id, format: f.format }]);
  }

  return rows.map((row) => {
    const covers = coverUrls(row.id, row.coverPath);
    const bookFiles = (filesByBook.get(row.id) ?? []).sort((a, b) =>
      a.format === b.format ? 0 : a.format === "epub" ? -1 : 1,
    );
    return {
      id: row.id,
      title: row.title,
      updated: new Date(row.updatedAt).toISOString(),
      authors: row.authors,
      summary: row.description,
      language: row.language,
      issued: row.publishedYear !== null ? String(row.publishedYear) : null,
      coverUrl: covers.coverUrl,
      thumbnailUrl: covers.thumbnailUrl,
      acquisitions: bookFiles.map((f) => ({
        href: `/api/v1/files/${f.id}`,
        type: mediaTypes[f.format],
      })),
    };
  });
}

function queryByRecent(db: Db, extra: SQL | undefined, options: PageOptions) {
  const after = options.cursor
    ? decodeCursor(options.cursor, ["number", "string"])
    : null;
  const conditions: (SQL | undefined)[] = [hasEbook, extra];
  if (after) {
    const [createdAt, id] = after;
    conditions.push(
      or(
        sql`${book.createdAt} < ${createdAt}`,
        and(eq(book.createdAt, createdAt), sql`${book.id} < ${id}`),
      ),
    );
  }
  const rows = db
    .select(ebookSelect)
    .from(book)
    .where(and(...conditions))
    .orderBy(desc(book.createdAt), desc(book.id))
    .limit(options.limit + 1)
    .all();
  const paged = toPage(rows, options.limit, (r) => [r.createdAt, r.id]);
  return {
    items: toAcquisitionEntries(db, paged.items),
    nextCursor: paged.nextCursor,
  };
}

function queryByTitle(db: Db, extra: SQL | undefined, options: PageOptions) {
  const after = options.cursor
    ? decodeCursor(options.cursor, ["string", "string"])
    : null;
  const conditions: (SQL | undefined)[] = [hasEbook, extra];
  if (after) {
    const [foldedTitle, id] = after;
    conditions.push(
      or(
        sql`${book.foldedTitle} > ${foldedTitle}`,
        and(eq(book.foldedTitle, foldedTitle), sql`${book.id} > ${id}`),
      ),
    );
  }
  const rows = db
    .select(ebookSelect)
    .from(book)
    .where(and(...conditions))
    .orderBy(asc(book.foldedTitle), asc(book.id))
    .limit(options.limit + 1)
    .all();
  const paged = toPage(rows, options.limit, (r) => [r.foldedTitle, r.id]);
  return {
    items: toAcquisitionEntries(db, paged.items),
    nextCursor: paged.nextCursor,
  };
}

export function listRecentEbooks(db: Db, options: PageOptions) {
  return queryByRecent(db, undefined, options);
}

export function listWantToReadEbooks(
  db: Db,
  userId: string,
  options: PageOptions,
) {
  return queryByRecent(
    db,
    sql`${currentReadingStatus(userId)} = 'want'`,
    options,
  );
}

export function listAuthorsWithEbooks(db: Db) {
  const rows = db
    .select({ authors: book.authors, updatedAt: book.updatedAt })
    .from(book)
    .where(hasEbook)
    .all();

  const map = new Map<string, { count: number; updatedAt: number }>();
  for (const row of rows) {
    for (const name of new Set(row.authors)) {
      const existing = map.get(name);
      if (existing) {
        existing.count += 1;
        if (row.updatedAt > existing.updatedAt) {
          existing.updatedAt = row.updatedAt;
        }
      } else {
        map.set(name, { count: 1, updatedAt: row.updatedAt });
      }
    }
  }

  return [...map.entries()]
    .map(([name, info]) => ({
      name,
      folded: fold(name),
      count: info.count,
      updatedAt: info.updatedAt,
    }))
    .sort(
      (a, b) =>
        a.folded.localeCompare(b.folded) || a.name.localeCompare(b.name),
    );
}

export function listEbooksByAuthor(
  db: Db,
  author: string,
  options: PageOptions,
) {
  return queryByTitle(
    db,
    sql`exists (select 1 from json_each(${book.authors}) where json_each.value = ${author})`,
    options,
  );
}

export function listGenresWithEbooks(db: Db) {
  const rows = db
    .select({
      id: genre.id,
      key: genre.key,
      name: genre.name,
      bookCount: count(book.id),
      updatedAt: max(book.updatedAt),
    })
    .from(genre)
    .innerJoin(book, and(eq(book.genreId, genre.id), hasEbook))
    .groupBy(genre.id)
    .all();

  return rows
    .map((row) => {
      const displayName = genreDisplayName(row);
      return {
        id: row.id,
        name: displayName,
        folded: fold(displayName),
        count: row.bookCount,
        updatedAt: row.updatedAt ?? 0,
      };
    })
    .sort(
      (a, b) =>
        a.folded.localeCompare(b.folded) || a.name.localeCompare(b.name),
    );
}

export function getGenreForOpds(db: Db, genreId: string) {
  const row = db
    .select({ id: genre.id, key: genre.key, name: genre.name })
    .from(genre)
    .where(eq(genre.id, genreId))
    .get();
  if (!row) throw new ApiError(404, "not_found", "Genre not found");
  return { id: row.id, name: genreDisplayName(row) };
}

export function listEbooksByGenre(
  db: Db,
  genreId: string,
  options: PageOptions,
) {
  const found = getGenreForOpds(db, genreId);
  const page = queryByTitle(db, eq(book.genreId, genreId), options);
  return { genre: found, ...page };
}

export function searchEbooks(db: Db, q: string, options: PageOptions) {
  const trimmed = q.trim();
  if (!trimmed) return { items: [], nextCursor: null };
  return queryByTitle(db, searchCondition(trimmed), options);
}
