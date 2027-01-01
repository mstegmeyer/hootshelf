import { useInfiniteQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useFormat } from "../../lib/format";
import type { Candidate } from "../books/queries";
import type { Details } from "./choices";
import type { Source } from "./folder-import";
import { FolderPage } from "./folder-page";
import { lookedUp, picked } from "./lookups";
import { type BatchItem, batchQuery, importItems, lookUpItem } from "./queries";
import { useBookLine } from "./use-book-line";

const knownProblems = [
  "duplicate_file",
  "format_exists",
  "unsupported_file",
  "unreadable_file",
  "file_too_large",
  "isbn_taken",
  "not_found",
] as const;

const source: Source<BatchItem, Details> = {
  kind: "ebooks",
  queryKey: batchQuery.queryKey,
  ask: lookUpItem,
  lookedUp: lookedUp<Candidate>,
  picked: picked<Candidate>,
  formatsOf: (item) => item.files.map(({ format }) => format),
  // A title alone may be the name of a file that is no catalogue's business.
  asksUnasked: ({ book, problem }) =>
    !problem && (book.isbns.length > 0 || book.authors.length > 0),
  send: async (choice) => (await importItems([choice]))[0],
};

export function ImportPage() {
  const { t } = useTranslation("imports");
  const format = useFormat();
  const bookLine = useBookLine();
  const items = useInfiniteQuery(batchQuery);
  const hasSomeInAudiobookFolder = items.data?.pages.some((page) =>
    page.items.some((item) => item.importFolder === "audiobook"),
  );

  return (
    <FolderPage
      source={source}
      title={t("title")}
      subtitle={t("subtitle")}
      empty={t("empty")}
      note={hasSomeInAudiobookFolder ? t("inAudiobookFolder") : undefined}
      items={items}
      coverPicker
      sourceName={(item) => (item.fromCalibre ? "Calibre" : t("fetch.files"))}
      problemText={(code) =>
        t(
          `problems.${
            (knownProblems as readonly string[]).includes(code)
              ? (code as (typeof knownProblems)[number])
              : "other"
          }`,
        )
      }
      describe={(item, shown) => {
        const book = shown
          ? {
              title: shown.details.title,
              subtitle: shown.details.subtitle,
              authors: shown.details.authors,
              series: shown.details.seriesName
                ? {
                    name: shown.details.seriesName,
                    position: shown.details.seriesPosition ?? null,
                  }
                : null,
            }
          : { ...item.book, subtitle: null };
        const files = item.files
          .map((file) =>
            file.format
              ? `${file.format.toUpperCase()} · ${format.fileSize(file.size)}`
              : file.path,
          )
          .join(", ");
        return {
          title: book.subtitle ? `${book.title}: ${book.subtitle}` : book.title,
          authors: book.authors,
          lines: [bookLine(book), files].filter(Boolean),
          coverUrl:
            shown?.cover?.previewUrl ?? shown?.coverPreviewUrl ?? item.coverUrl,
          badge: shown
            ? t("catalogues")
            : item.fromCalibre
              ? t("calibre")
              : undefined,
        };
      }}
    />
  );
}
