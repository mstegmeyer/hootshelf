import { clock, extraIsbns, normalizeIsbn, plainText } from "@hootshelf/core";
import type { InferResponseType } from "hono/client";
import { holdsSubtitle } from "../../books/matches.ts";
import { inTurn } from "../../files/turns.ts";
import { type Api, after, Refusal, unwrap } from "../api.ts";
import {
  bookWith,
  type Candidate,
  dayNeeded,
  fromCandidate,
  holdings,
  isNewSeries,
  lookUp,
  namedSeries,
  sameBooks,
  takenFrom,
  unknownSeries,
  withIsbn,
} from "../books.ts";
import { isbn13Of } from "../inputs.ts";
import { type KnownBook, knownLine } from "../shapes.ts";
import { asks } from "../tool.ts";
import {
  contentsOf,
  fileCandidate,
  formatOf,
  protectedNote,
  uploadGone,
  withHolder,
} from "../uploads.ts";

/** The fields that say something, so that the others do not override. */
const stated = <T extends object>(fields: T) =>
  Object.fromEntries(
    Object.entries(fields).filter(
      ([, value]) =>
        value !== undefined &&
        value !== null &&
        !(Array.isArray(value) && value.length === 0),
    ),
  ) as Partial<T>;

/** What to call instead of adding the upload's book again. */
const insteadOf = (format: string, startReading: boolean | undefined) =>
  `If its files (files) do not name ${format}, call add_to_book with that bookId, as: file and this uploadId. If they do, it has such a file already: nothing is to be done, and replacing it is done in the app.${startReading ? " To record that they are reading it, call set_reading_status with reading." : ""}`;

const unhelpful: Record<string, string | undefined> = {
  metadata_not_found: "The catalogues do not know the given ISBN",
  metadata_unavailable: "The catalogues did not answer about the given ISBN",
};

const unstoredIsbn = (isbn: string) =>
  `The file names another ISBN, ${isbn}, which was not stored.`;

type Input = {
  uploadId: string;
  isbn?: string;
  title?: string;
  subtitle?: string;
  authors?: string[];
  pageCount?: number;
  publishedYear?: number;
  language?: string;
  series?: { name: string; position?: number | null };
  startReading?: boolean;
  day?: string;
  differentFrom: string[];
};

/** add_book with an upload: a new book that has its file. */
export function addUpload(api: Api, input: Input) {
  const { uploadId, startReading, day, differentFrom } = input;
  if (startReading && day === undefined) throw dayNeeded();
  const given = input.isbn === undefined ? undefined : isbn13Of(input.isbn);
  // A second call for the same upload waits, and then finds it gone.
  return inTurn(`mcp:upload:${uploadId}`, async () => {
    const contents = await contentsOf(api, uploadId);
    const format = formatOf(contents);
    const own = fileCandidate(contents);

    const notes: string[] = [];
    const isbnAsk = (item: KnownBook, isbn: string) =>
      asks(
        "known_isbn",
        `Hootshelf already has a book with the ISBN ${isbn} (in book; its id is the bookId). Nothing was changed. ${insteadOf(format, startReading)} Only if the person says it is not the book meant, call add_book again with differentFrom listing its id as well as those already there; the ISBN is then not stored.`,
        { book: knownLine(item), ...holdings(item) },
      );
    const ownIsbn = normalizeIsbn(own?.isbn13 ?? "") ?? undefined;
    // A given ISBN is the one that is stored; both may be of a book known.
    const wanted = given ?? ownIsbn;
    let isbns = wanted ? [wanted] : [];
    for (const isbn of new Set([given, ownIsbn])) {
      if (!isbn) continue;
      const item = await withIsbn(api, isbn);
      if (!item) continue;
      if (!differentFrom.includes(item.book.id)) return isbnAsk(item, isbn);
      if (isbn === wanted) {
        isbns = [];
        notes.push(
          `The ISBN ${isbn} is another book's (${item.book.id}), so it was not stored.`,
        );
      }
    }
    if (given && ownIsbn && ownIsbn !== given) {
      notes.push(unstoredIsbn(ownIsbn));
    }

    const fromFile = own && fromCandidate(own);
    let catalogued: Candidate | undefined;
    if (input.title === undefined && given) {
      try {
        catalogued = await lookUp(api, given);
      } catch (error) {
        // The file says enough to go on without them.
        const why = error instanceof Refusal && unhelpful[error.code];
        if (!why || !fromFile?.title) throw error;
        notes.push(`${why}, ${given}, so the details come from the file.`);
      }
    }
    const fromCatalogue = catalogued && fromCandidate(catalogued);
    const title = input.title ?? fromCatalogue?.title ?? fromFile?.title;
    if (!title) {
      throw new Refusal(
        "title_needed",
        "Nothing was changed: the file names no title. Ask the person for the title and authors and call again with them",
      );
    }
    const { subtitle, authors, pageCount, publishedYear, language } = input;
    const typed = {
      title: input.title,
      subtitle,
      authors,
      pageCount,
      publishedYear,
      language,
    };
    const found: Partial<ReturnType<typeof fromCandidate>> = {
      ...stated(fromFile ?? {}),
      ...stated(fromCatalogue ?? {}),
    };
    if (found.subtitle && holdsSubtitle(title, found.subtitle)) {
      delete found.subtitle;
    }
    // A position belongs to its series.
    if (fromCatalogue?.seriesId) {
      found.seriesPosition = fromCatalogue.seriesPosition;
    }
    // Audiobooks bring their series along, as those of the import folder do.
    const series =
      input.series ??
      (contents.kind === "audiobook" && !found.seriesId
        ? own?.series
        : undefined);
    const newSeries = series && (await isNewSeries(api, series.name));
    const book = {
      ...found,
      ...(series && namedSeries(series)),
      // The file's own cover is taken when none is sent.
      coverUrl: contents.coverUrl ? undefined : found.coverUrl,
      ...stated(typed),
      title,
      isbns,
    };

    // As without an upload, so that two ways to the same book take turns.
    return inTurn(`mcp:add:${plainText(title)}`, async () => {
      const same = (
        await sameBooks(api, title, book.authors ?? [], book.subtitle)
      ).filter((item) => !differentFrom.includes(item.book.id));
      if (same.length) {
        return asks(
          "maybe_known",
          `Hootshelf already has ${same.length > 1 ? "books" : "a book"} that may be this one (in books). Nothing was changed. If one of them is the book meant: ${insteadOf(format, startReading)} Only if the person says it is a different book, call add_book again with differentFrom listing the ids of all books named here as well as those already in differentFrom.`,
          { books: same.map(bookWith) },
        );
      }

      let created: InferResponseType<Api["books"]["$post"], 201>;
      try {
        created = await unwrap(
          api.books.$post({
            json: {
              ...book,
              upload: uploadId,
              startedOn: startReading ? day : undefined,
            },
          }),
        );
      } catch (error) {
        // Added since the question above.
        if (error instanceof Refusal && error.code === "isbn_taken") {
          for (const isbn of isbns) {
            const item = await withIsbn(api, isbn);
            if (item) return isbnAsk(item, isbn);
          }
        }
        throw await withHolder(api, error);
      }

      const unknown = created.series
        ? undefined
        : unknownSeries(catalogued?.series ?? own?.series);
      if (unknown) {
        notes.push(
          "The file or the catalogue names a series that the library does not have (in outsideText), so no series was set.",
        );
      }
      if (contents.kind === "ebook" && contents.isProtected) {
        notes.push(protectedNote);
      }
      const [file] = created.files;
      const addedIsbns = created.isbns.filter((isbn) => isbn !== given);
      return {
        done: true,
        book: {
          id: created.id,
          title: created.title,
          authors: created.authors,
        },
        file: file && { id: file.id, format: file.format },
        reading: startReading
          ? { status: "reading", startedOn: day }
          : undefined,
        fromFileOrCatalogue: {
          ...takenFrom(created, { ...typed, series: input.series }),
          narrators: created.narrators.length ? created.narrators : undefined,
          isbns: addedIsbns.length ? addedIsbns : undefined,
          length: created.duration ? clock(created.duration) : undefined,
        },
        newSeries: newSeries || undefined,
        outsideText: unknown,
        notes,
      };
    });
  });
}

const kindNames = {
  audio: "an audiobook",
  epub: "an EPUB file",
  pdf: "a PDF file",
};

type Book = InferResponseType<Api["books"][":id"]["$get"], 200>;

/** What the file brought to the book besides itself. */
function filledIn(before: Book, now: Book) {
  const filled = {
    cover: !before.coverUrl && now.coverUrl ? true : undefined,
    narrators:
      !before.narrators.length && now.narrators.length
        ? now.narrators
        : undefined,
    pageCount:
      now.pageCount !== before.pageCount
        ? (now.pageCount ?? undefined)
        : undefined,
    length:
      now.duration && now.duration !== before.duration
        ? clock(now.duration)
        : undefined,
  };
  return Object.values(filled).some(Boolean) ? filled : undefined;
}

/** add_to_book with as: file. All checks come first, then the two writes. */
export async function attachUpload(
  api: Api,
  book: Book,
  uploadId: string,
  given: string | undefined,
) {
  const files = () => book.files.map((file) => file.format);
  const contents = await contentsOf(api, uploadId, () =>
    uploadGone(
      "If an earlier call added it, the book has it (files names the kinds of files it has): look there before you send the file again",
      { files: files() },
    ),
  );
  const format = formatOf(contents);
  const taken = () =>
    new Refusal(
      "format_exists",
      `Nothing was changed: the book has ${kindNames[format]} already (files names its files). Replacing it is done in the app`,
      { files: files() },
    );
  if (files().includes(format)) throw taken();

  const notes: string[] = [];
  const has = { book: { id: book.id, isbns: book.isbns } };
  const added: string[] = [];
  if (extraIsbns(has, given ?? null) && given) added.push(given);
  else if (given) notes.push("The book had that ISBN already.");
  const own = normalizeIsbn(fileCandidate(contents)?.isbn13 ?? "");
  if (given && own && own !== given) {
    if (extraIsbns(has, own)) notes.push(unstoredIsbn(own));
  } else if (!given && own && extraIsbns(has, own)) {
    const other = await withIsbn(api, own);
    if (other) {
      notes.push(
        `The file names the ISBN ${own}, which another book has (${other.book.id}), so it was not stored.`,
      );
    } else added.push(own);
  }

  const param = { id: book.id };
  let changed: Book;
  try {
    changed = await unwrap(
      api.books[":id"].files.$post({ param, json: { upload: uploadId } }),
    );
  } catch (error) {
    if (error instanceof Refusal && error.code === "format_exists") {
      throw taken();
    }
    throw await withHolder(api, error);
  }
  if (added.length) {
    await after(
      "The file was added, but its ISBN was not stored",
      unwrap(
        api.books[":id"].$patch({
          param,
          json: { isbns: [...changed.isbns, ...added] },
        }),
      ),
    );
  }
  if (book.duration && changed.duration !== book.duration) {
    notes.push(
      changed.duration
        ? `The book's length is now the audiobook's, ${clock(changed.duration)}; it was ${clock(book.duration)}.`
        : `The book's length, ${clock(book.duration)}, was removed: the audiobook's own could not be read.`,
    );
  }
  if (contents.kind === "ebook" && contents.isProtected) {
    notes.push(protectedNote);
  }
  const file = changed.files.find((now) => now.format === format);
  return {
    done: true,
    book: { id: book.id, title: book.title, authors: book.authors },
    file: file && { id: file.id, format: file.format },
    fromFile: filledIn(book, changed),
    isbnStored: added[0],
    notes,
  };
}
