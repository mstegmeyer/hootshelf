import type { InferResponseType } from "hono/client";
import { uploadEntry } from "../audiobooks/staged.ts";
import { type Api, Refusal, unwrap } from "./api.ts";
import type { Candidate } from "./books.ts";
import { copyLine, isOwned } from "./shapes.ts";

export type Upload = InferResponseType<Api["uploads"][":id"]["$get"], 200>;
export type Contents = NonNullable<Upload["contents"]>;

/** The format of the file that a book gets from these contents. */
export const formatOf = (contents: Contents) =>
  contents.kind === "ebook" ? contents.format : "audio";

export const protectedNote = "The e-book is copy-protected (DRM).";

/** What an audiobook without an album tag is called, which names no book. */
const placeholder = uploadEntry("").name;

/**
 * What the file says about its book, in the shape of a catalogue's result; its
 * title is empty when the file names none.
 */
export function fileCandidate(contents: Contents): Candidate | undefined {
  if (contents.kind === "ebook") return contents.candidate ?? undefined;
  const {
    authors,
    description,
    genreId,
    isbn13,
    language,
    publishedYear,
    series,
    subtitle,
  } = contents.candidate;
  const isPlaceholder =
    contents.name === placeholder && contents.candidate.title === placeholder;
  const title = isPlaceholder ? "" : contents.candidate.title;
  return {
    isbn13,
    title,
    subtitle,
    authors,
    description,
    pageCount: null,
    publishedYear,
    language,
    coverUrl: null,
    coverPreviewUrl: null,
    publisher: null,
    sources: [],
    series,
    genreId,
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

/** `advice` says where to look for what an earlier call may have added. */
export const uploadGone = (
  advice = "If an earlier call added it, the book is in the library: look with search_library before you send the file again",
  details: Record<string, unknown> = {},
) =>
  new Refusal(
    "not_found",
    `There is no upload with that id: it ends after a day unused, and once its file is added. Nothing was changed. ${advice}`,
    details,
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
  const { id, title, authors, copies, files } = book;
  return new Refusal(
    error.code,
    "This file is in the library already: the book in book has it. Nothing was changed, and there is no need to add it again",
    {
      book: {
        id,
        title,
        authors,
        inLibrary: isOwned(book),
        copies: copies.length ? copies.map(copyLine) : undefined,
        files: files.length ? files.map((file) => file.format) : undefined,
      },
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
