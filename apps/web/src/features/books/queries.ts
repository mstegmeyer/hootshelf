import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { ApiError, api, unwrap } from "../../lib/api";

const fetchBook = (id: string) =>
  unwrap(api.books[":id"].$get({ param: { id } }));

export type BookDetail = Awaited<ReturnType<typeof fetchBook>>;
export type CopyDetail = BookDetail["copies"][number];
export type FileDetail = BookDetail["files"][number];

export const bookQuery = (id: string) =>
  queryOptions({
    queryKey: ["books", id],
    queryFn: () => fetchBook(id),
    retry: (failures, error) =>
      !(error instanceof ApiError && error.status === 404) && failures < 3,
  });

/**
 * Refreshes everything that shows books, copies or location and genre counts,
 * and the reading lists, which depend on what the household owns.
 */
export const refreshCatalogue = (queryClient: QueryClient) =>
  Promise.all(
    [["library"], ["books"], ["locations"], ["genres"], ["reading"]].map(
      (queryKey) => queryClient.invalidateQueries({ queryKey }),
    ),
  );

/** A `YYYY-MM-DD` date from the API as a local date. */
export function fromIsoDate(value: string) {
  const [year = 0, month = 1, day = 1] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export const lookupIsbn = (isbn: string) =>
  unwrap(api.metadata.isbn[":isbn"].$get({ param: { isbn } }));

export const searchCatalogues = async (q: string) =>
  (await unwrap(api.metadata.search.$get({ query: { q } }))).items;

/** A book found in the catalogues. */
export type Candidate = Awaited<ReturnType<typeof lookupIsbn>>;
/** A book of the library that a lookup or upload may belong to. */
export type BookMatch = Candidate["matches"][number];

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

/** Deletes a file of a book; the book goes with its last file. */
export const removeFile = (fileId: string) =>
  unwrap(api.files[":fileId"].$delete({ param: { fileId } }));

export const lookUpCover = (bookId: string) =>
  unwrap(api.books[":id"].cover.lookup.$post({ param: { id: bookId } }));

export const updateFromCatalogue = (bookId: string) =>
  unwrap(api.books[":id"].lookup.$post({ param: { id: bookId } }));

export async function uploadCover(bookId: string, file: File) {
  return unwrap(
    api.books[":id"].cover.$put({ param: { id: bookId }, form: { file } }),
  );
}
