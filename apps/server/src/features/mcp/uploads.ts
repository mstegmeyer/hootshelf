import type { InferResponseType } from "hono/client";
import { type Api, Refusal, unwrap } from "./api.ts";
import { type Candidate, holdings, sameBooks } from "./books.ts";
import { knownLine } from "./shapes.ts";

export type Upload = InferResponseType<Api["uploads"][":id"]["$get"], 200>;
export type Contents = NonNullable<Upload["contents"]>;

/** The format of the file that a book gets from these contents. */
export const formatOf = (contents: Contents) =>
  contents.kind === "ebook" ? contents.format : "audio";

export const protectedNote = "The e-book is copy-protected (DRM).";

/** What the file says about its book, in the shape of a catalogue's result. */
export function fileCandidate(contents: Contents): Candidate | undefined {
  if (contents.kind === "ebook") return contents.candidate ?? undefined;
  const { title, authors, publishedYear } = contents.candidate;
  return {
    isbn13: null,
    title,
    subtitle: null,
    authors,
    description: null,
    pageCount: null,
    publishedYear,
    language: null,
    coverUrl: null,
    coverPreviewUrl: null,
    publisher: null,
    sources: [],
    series: null,
    genreId: null,
    format: null,
    matches: [],
  };
}

/** The files under the names that their pieces are sent with. */
export const heldFiles = (files: Upload["files"]) =>
  files.map(({ name, sentAs, size, complete }) => ({
    name: sentAs ?? name,
    size,
    complete,
  }));

export const uploadGone = () =>
  new Refusal(
    "not_found",
    "There is no upload with that id: it ends after a day unused, and once its file is added. Nothing was changed. If an earlier call added it, the book is in the library: look with search_library before you send the file again",
  );

/**
 * The refusal of a file the library has, naming the book that has it; every
 * other error is returned as it is.
 */
export async function withHolder(api: Api, error: unknown) {
  if (!(error instanceof Refusal) || error.code !== "duplicate_file") {
    return error;
  }
  const param = { id: String(error.details.bookId) };
  const book = await unwrap(api.books[":id"].$get({ param }));
  const item = (await sameBooks(api, book.title, book.authors)).find(
    (same) => same.book.id === book.id,
  );
  return new Refusal(
    error.code,
    "This file is in the library already: the book in book has it. Nothing was changed, and there is no need to add it again",
    {
      book: item
        ? { ...knownLine(item), ...holdings(item) }
        : { id: book.id, title: book.title, authors: book.authors },
    },
  );
}

export async function readUpload(
  api: Api,
  id: string,
  gone: () => Refusal = uploadGone,
) {
  try {
    return await unwrap(api.uploads[":id"].$get({ param: { id } }));
  } catch (error) {
    if (error instanceof Refusal && error.code === "not_found") throw gone();
    throw await withHolder(api, error);
  }
}

/** What a complete upload holds; an incomplete one is refused. */
export async function contentsOf(api: Api, id: string, gone?: () => Refusal) {
  const { files, contents } = await readUpload(api, id, gone);
  if (contents) return contents;
  throw new Refusal(
    "upload_incomplete",
    "The upload is not complete: files names what it holds. Nothing was changed. Send the rest, then call again",
    { files: heldFiles(files) },
  );
}
