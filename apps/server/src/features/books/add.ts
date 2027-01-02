import { eq } from "drizzle-orm";
import { ApiError } from "../../api/errors.ts";
import { book } from "../../db/schema.ts";
import type { Deps } from "../../deps.ts";
import { resolveCatalogues } from "../catalogues/service.ts";
import type { ContactInput } from "../contacts/service.ts";
import { borrowBook } from "../loans/service.ts";
import type { SourceName } from "../metadata/source.ts";
import { assertNotInFuture, setStatus } from "../reading/status.ts";
import { attachOpened, openUpload } from "../uploads/service.ts";
import { storeCoverFromUrl } from "./covers.ts";
import {
  type BookInput,
  type CopyInput,
  createBook,
  deleteBookIfUnreferenced,
  unique,
} from "./service.ts";

/**
 * The new book's first ownership. `POST /books` takes exactly one; the demo
 * seeds e-books that also have a copy.
 */
type Ownership = {
  copy?: CopyInput;
  borrowedFrom?: ContactInput;
  /** The day the borrowed loan starts, in the client's calendar; needed with `borrowedFrom`. */
  borrowedOn?: string;
  /** The day the borrowed book should go back by, if one was agreed. */
  borrowedDueOn?: string | null;
  wantToRead?: boolean;
  /** The day the signed-in user starts reading the new book, if they do. */
  startedOn?: string;
  /** An upload's id: its e-book or audiobook becomes the book's file. */
  upload?: string;
};

export type AddInput = BookInput &
  Ownership & {
    id?: string;
    /** How the book sorts by author; guessed from the first author when empty. */
    sortAs?: string;
    /** A cover found by a lookup; downloaded when the book is created. */
    coverUrl?: string;
    sources?: SourceName[];
  };

/**
 * Creates a book with its first ownership and returns its id. Adding to a
 * book the library has goes through that book's own routes, so an ISBN of
 * another book is refused (409 `isbn_taken`, from `createBook`). The lookup's
 * cover is downloaded; without one, the book takes the upload's.
 */
export async function addBook(
  { db, paths, clock, config }: Pick<Deps, "db" | "paths" | "clock" | "config">,
  userId: string,
  input: AddInput,
) {
  // Sent again after a lost answer: the first try used up the ISBN and upload.
  if (input.id && db.select().from(book).where(eq(book.id, input.id)).get()) {
    return input.id;
  }
  // Refused before anything is created: the status is set last.
  assertNotInFuture(clock, input.startedOn ?? null);
  const opened = input.upload
    ? await openUpload(db, paths, input.upload)
    : undefined;

  const bookId = db.transaction(() => {
    const id = createBook(
      db,
      userId,
      {
        ...input,
        // Only when not sent at all: a field that was cleared stays empty.
        narrators:
          input.narrators ??
          (opened?.kind === "audiobook"
            ? opened.staged.candidate.narrators
            : []),
        isbns: unique(input.isbns ?? []),
        sources: input.sources ?? [],
      },
      clock,
    );
    if (input.borrowedFrom) {
      if (!input.borrowedOn) {
        throw new ApiError(
          400,
          "validation_failed",
          "borrowedOn: needed with borrowedFrom",
        );
      }
      borrowBook(db, id, {
        contact: input.borrowedFrom,
        startedOn: input.borrowedOn,
        dueOn: input.borrowedDueOn,
      });
    }
    if (input.wantToRead) setStatus(db, clock, userId, id, "want", null);
    return id;
  });

  if (input.coverUrl) {
    await storeCoverFromUrl(
      db,
      paths,
      resolveCatalogues(db, config.catalogues),
      bookId,
      input.coverUrl,
    );
  }
  if (opened && input.upload) {
    try {
      await attachOpened(
        db,
        paths,
        clock,
        userId,
        input.upload,
        opened,
        bookId,
      );
    } catch (error) {
      // A book created only to hold the file must not stay behind without it.
      await deleteBookIfUnreferenced(db, paths, clock, bookId);
      throw error;
    }
  }
  // After the file: a reading status would keep a book whose file was refused.
  if (input.startedOn) {
    setStatus(db, clock, userId, bookId, "reading", input.startedOn);
  }
  return bookId;
}
