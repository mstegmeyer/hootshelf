import { isValidPageCount, isValidPublishedYear } from "./book-numbers.ts";

/** What keeps a book typed by hand from being added, and where that stands. */
export const wrongFields = (values: {
  title: string;
  pageCount: string;
  publishedYear: string;
}) => {
  const pageCount = !isValidPageCount(values.pageCount);
  const publishedYear = !isValidPublishedYear(values.publishedYear);
  return {
    title: values.title.trim() === "",
    pageCount,
    publishedYear,
    folded: pageCount || publishedYear,
  };
};
