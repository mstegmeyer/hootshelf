import { useInfiniteQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useFormat } from "../../lib/format";
import type { Candidate } from "../books/queries";
import {
  audiobookLookedUp,
  audiobookPicked,
  type Fills,
  gapsLeft,
} from "./audiobook-lookups";
import type { Source } from "./folder-import";
import { FolderPage } from "./folder-page";
import {
  type AudiobookItem,
  audiobookBatchQuery,
  importAudiobooks,
  lookUpAudiobook,
} from "./queries";
import { useBookLine } from "./use-book-line";

const guideUrl =
  "https://github.com/mstegmeyer/hootshelf/wiki/Moving-from-Audible";

function useProblemText() {
  const { t } = useTranslation("imports");
  return (code: string) => {
    switch (code) {
      case "duplicate_file":
      case "not_found":
        return t(`problems.${code}`);
      case "unreadable_file":
      case "format_exists":
      case "mixed_folder":
      case "crowded_folder":
      case "changed":
        return t(`audiobooks.problems.${code}`);
      default:
        return t("problems.other");
    }
  };
}

const source: Source<AudiobookItem, Fills> = {
  kind: "audiobooks",
  queryKey: audiobookBatchQuery.queryKey,
  ask: lookUpAudiobook,
  lookedUp: audiobookLookedUp<Candidate>,
  picked: audiobookPicked<Candidate>,
  formatsOf: () => ["audio"],
  // A title alone may be the name of a file that is no catalogue's business.
  asksUnasked: ({ book, gaps, problem }) =>
    !problem &&
    gaps.length > 0 &&
    (book.isbn13 !== null || book.authors.length > 0),
  send: async (choice, { files, size }) =>
    (await importAudiobooks([{ ...choice, files, size }]))[0],
};

export function AudiobookImportPage() {
  const { t } = useTranslation("imports");
  const { t: tAudiobooks } = useTranslation("audiobooks");
  const format = useFormat();
  const bookLine = useBookLine();
  const problemText = useProblemText();
  const items = useInfiniteQuery(audiobookBatchQuery);
  return (
    <FolderPage
      source={source}
      title={t("audiobooks.title")}
      subtitle={
        <>
          {t("audiobooks.subtitle")}{" "}
          <a href={guideUrl} target="_blank" rel="noreferrer">
            {t("audiobooks.guide")}
          </a>
        </>
      }
      empty={t("audiobooks.empty")}
      items={items}
      sourceName={() => t("fetch.files")}
      problemText={problemText}
      describe={(item, shown) => {
        const { book } = item;
        // Only a new book is completed; a book of the library keeps its details.
        const gaps = gapsLeft(item.gaps, shown?.details);
        const files = [
          item.duration > 0 ? format.length(item.duration) : null,
          tAudiobooks("file.tracks", { count: item.files }),
          format.fileSize(item.size),
        ]
          .filter((text) => text !== null)
          .join(" · ");
        const authors = book.authors.length
          ? book.authors
          : (shown?.details.authors ?? []);
        return {
          title: book.subtitle ? `${book.title}: ${book.subtitle}` : book.title,
          authors,
          lines: [
            bookLine({ ...book, authors }),
            item.key,
            files,
            gaps.length > 0 && !item.problem
              ? t("audiobooks.missing", {
                  gaps: format.list(
                    gaps.map((gap) => t(`audiobooks.gaps.${gap}`)),
                  ),
                })
              : "",
          ].filter(Boolean),
          coverUrl: shown?.coverPreviewUrl ?? item.coverUrl,
          badge:
            shown && gaps.length < item.gaps.length
              ? t("catalogues")
              : undefined,
        };
      }}
    />
  );
}
