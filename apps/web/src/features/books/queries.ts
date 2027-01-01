import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { ApiError, api, unwrap } from "../../lib/api";
import { invalidate, queryKeys } from "../../lib/query-keys";

export const fetchBook = (id: string, signal?: AbortSignal) =>
  unwrap(api.books[":id"].$get({ param: { id } }, { init: { signal } }));

export type BookDetail = Awaited<ReturnType<typeof fetchBook>>;
export type CopyDetail = BookDetail["copies"][number];
export type FileDetail = BookDetail["files"][number];

export const bookQuery = (id: string) =>
  queryOptions({
    queryKey: queryKeys.books.detail(id),
    queryFn: () => fetchBook(id),
    retry: (failures, error) =>
      !(error instanceof ApiError && error.status === 404) && failures < 3,
  });

/**
 * Refreshes everything that shows books, copies or location and genre counts,
 * and the reading lists, which depend on what the household owns.
 */
export const refreshCatalogue = (queryClient: QueryClient) =>
  invalidate(queryClient, "catalogue");

export const lookupIsbn = (isbn: string) =>
  unwrap(api.metadata.isbn[":isbn"].$get({ param: { isbn } }));

export const searchCatalogues = async (q: string) =>
  (await unwrap(api.metadata.search.$get({ query: { q } }))).items;

/** A book found in the catalogues. */
export type Candidate = Awaited<ReturnType<typeof lookupIsbn>>;
/** A book of the library that a lookup or upload may belong to. */
export type BookMatch = Candidate["matches"][number];

/** Of an e-book on its way to the book on its page. */
export const ebookUploadKey = (bookId: string) => ["ebookUpload", bookId];

/** Gives the book the e-book or audiobook of a finished upload. */
export const attachUpload = (
  bookId: string,
  upload: string,
  replace: boolean,
) =>
  unwrap(
    api.books[":id"].files.$post({
      param: { id: bookId },
      json: { upload, replace },
    }),
  );

/**
 * Deletes a file of a book, unless it was replaced since `createdAt`, or with
 * `missing` is on the disk; the book goes with its last file.
 */
export const removeFile = (
  fileId: string,
  { createdAt, missing }: { createdAt: number; missing?: true },
  init?: RequestInit,
) =>
  unwrap(
    api.files[":fileId"].$delete(
      {
        param: { fileId },
        query: { createdAt: String(createdAt), missing: missing && "true" },
      },
      { init },
    ),
  );

/** The languages the library's books are in, each with how many have it. */
export const languagesQuery = queryOptions({
  queryKey: queryKeys.library.languages(),
  queryFn: async () => (await unwrap(api.books.languages.$get())).items,
});

/** The server takes no more. */
const maxCoverIsbns = 10;

/** The covers to choose from for a book, by its title if it has no ISBNs. */
export const coversQuery = (
  isbns: string[],
  language: string | null,
  title: string,
  author: string | undefined,
) =>
  queryOptions({
    queryKey: queryKeys.covers.list(isbns, language, title, author),
    queryFn: () =>
      unwrap(
        api.metadata.covers.$get({
          query: {
            ...(isbns.length
              ? { isbns: isbns.slice(0, maxCoverIsbns).join(",") }
              : {}),
            ...(language ? { language } : {}),
            title,
            ...(author ? { author } : {}),
          },
        }),
      ),
  });

export const chooseCover = (bookId: string, url: string) =>
  unwrap(
    api.books[":id"].cover.choose.$post({
      param: { id: bookId },
      json: { url },
    }),
  );

export const updateFromCatalogue = (bookId: string) =>
  unwrap(api.books[":id"].lookup.$post({ param: { id: bookId } }));

export async function uploadCover(bookId: string, file: File) {
  return unwrap(
    api.books[":id"].cover.$put({ param: { id: bookId }, form: { file } }),
  );
}
