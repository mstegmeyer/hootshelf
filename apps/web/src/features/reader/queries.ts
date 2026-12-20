import { queryOptions } from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import { positionQuery } from "../audiobooks/queries";
import type { BookDetail, FileDetail } from "../books/queries";

export { positionQuery };

/** Whether a file can be opened in the in-browser EPUB reader. */
export const isReadableEpub = (
  file: Pick<FileDetail, "format" | "missing" | "isProtected">,
): boolean => file.format === "epub" && !file.missing && !file.isProtected;

/** The book's readable (present, non-protected) EPUB file, if it has one. */
export const readableEpubOf = (book: BookDetail): FileDetail | undefined =>
  book.files.find(isReadableEpub);

/** Metadata for a stored file and its book, for opening `/read/$fileId` directly. */
export const fileInfoQuery = (fileId: string) =>
  queryOptions({
    queryKey: queryKeys.files.info(fileId),
    queryFn: () =>
      unwrap(api.files[":fileId"].info.$get({ param: { fileId } })),
  });
