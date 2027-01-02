import { isValidPageCount, isValidPublishedYear } from "@hootshelf/core";

/** What keeps a book typed by hand from being added, and where that stands. */
export const wrongFields = (values: {
  title: string;
  pageCount: string;
  publishedYear: string;
}) => ({
  title: values.title.trim() === "",
  folded:
    !isValidPageCount(values.pageCount) ||
    !isValidPublishedYear(values.publishedYear),
});
