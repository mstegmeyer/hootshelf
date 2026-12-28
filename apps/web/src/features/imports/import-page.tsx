import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BookOpen, LoaderCircle, RefreshCw, Undo2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { ApiError } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { lookupIsbn } from "../books/queries";
import { BatchPage, BatchRow, useBookLine } from "./batch-page";
import { type Details, fetchedDetails, type Option } from "./choices";
import { type BatchItem, batchQuery, importItems } from "./queries";

/** Details fetched for a row, with the cover a browser can show. */
type Fetched = { details: Details; coverPreviewUrl: string | null };

const knownProblems = [
  "duplicate_file",
  "format_exists",
  "unsupported_file",
  "unreadable_file",
  "file_too_large",
  "isbn_taken",
  "not_found",
] as const;

function useProblemText() {
  const { t } = useTranslation("imports");
  return (code: string) =>
    t(
      `problems.${
        (knownProblems as readonly string[]).includes(code)
          ? (code as (typeof knownProblems)[number])
          : "other"
      }`,
    );
}

export function ImportPage() {
  const { t } = useTranslation("imports");
  const queryClient = useQueryClient();
  const items = useInfiniteQuery(batchQuery);
  const [fetched, setFetched] = useState(new Map<string, Fetched>());
  const problemText = useProblemText();
  const hasSomeInAudiobookFolder = items.data?.pages.some((page) =>
    page.items.some((item) => item.importFolder === "audiobook"),
  );
  return (
    <BatchPage
      title={t("title")}
      subtitle={t("subtitle")}
      empty={t("empty")}
      note={hasSomeInAudiobookFolder ? t("inAudiobookFolder") : undefined}
      items={items}
      details={
        new Map([...fetched].map(([key, { details }]) => [key, details]))
      }
      send={async (choice) => (await importItems([choice]))[0]}
      onCheckAgain={() => {
        setFetched(new Map());
        void queryClient.resetQueries({ queryKey: batchQuery.queryKey });
      }}
      problemText={problemText}
      renderItem={(item, option, onChange) => (
        <ItemRow
          item={item}
          option={option}
          onChange={onChange}
          fetched={fetched.get(item.key) ?? null}
          onFetched={(found) =>
            setFetched((current) => {
              const next = new Map(current);
              if (found) next.set(item.key, found);
              else next.delete(item.key);
              return next;
            })
          }
        />
      )}
    />
  );
}

function ItemRow({
  item,
  option,
  onChange,
  fetched,
  onFetched,
}: {
  item: BatchItem;
  option: Option;
  onChange: (option: Option) => void;
  fetched: Fetched | null;
  onFetched: (found: Fetched | null) => void;
}) {
  const { t } = useTranslation("imports");
  const format = useFormat();
  const bookLine = useBookLine();
  const problemText = useProblemText();
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const readable = item.files.every((file) => file.format !== null);
  const [isbn] = item.book.isbns;
  // Fetched details only go with a new book; a book of the library keeps its own.
  const shown = option === "new" ? fetched : null;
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
  const details = bookLine(book);
  const files = item.files
    .map((file) =>
      file.format
        ? `${file.format.toUpperCase()} · ${format.fileSize(file.size)}`
        : file.path,
    )
    .join(", ");

  const fetchDetails = async () => {
    if (!isbn) return;
    setFetching(true);
    setFetchError(null);
    try {
      const found = await lookupIsbn(isbn);
      onFetched({
        details: fetchedDetails(item.book, found),
        coverPreviewUrl: found.coverPreviewUrl,
      });
    } catch (error) {
      setFetchError(
        error instanceof ApiError && error.code === "metadata_not_found"
          ? t("fetch.notFound")
          : t("fetch.unavailable"),
      );
    } finally {
      setFetching(false);
    }
  };

  return (
    <BatchRow
      item={item}
      icon={BookOpen}
      coverUrl={shown?.coverPreviewUrl ?? item.coverUrl}
      title={book.subtitle ? `${book.title}: ${book.subtitle}` : book.title}
      badge={
        shown ? t("catalogues") : item.fromCalibre ? t("calibre") : undefined
      }
      lines={details ? [details, files] : [files]}
      problem={
        <>
          {fetchError && option === "new" && (
            <p className="text-[13px] text-danger leading-[18px]">
              {fetchError}
            </p>
          )}
          {item.problem && (
            <p className="text-[13px] text-danger leading-[18px]">
              {problemText(item.problem.code)}
              {item.duplicateOf && (
                <>
                  {" "}
                  <Link
                    to="/books/$bookId"
                    params={{ bookId: item.duplicateOf }}
                  >
                    {t("openBook")}
                  </Link>
                </>
              )}
            </p>
          )}
        </>
      }
      action={
        isbn &&
        option === "new" && (
          <Button
            variant="ghost"
            className="size-10 shrink-0 p-0 text-accent hover:text-accent-hover"
            aria-label={t(shown ? "fetch.revert" : "fetch.action", {
              title: item.book.title,
              source: item.fromCalibre ? "Calibre" : t("fetch.files"),
            })}
            title={t(shown ? "fetch.revert" : "fetch.action", {
              title: item.book.title,
              source: item.fromCalibre ? "Calibre" : t("fetch.files"),
            })}
            disabled={fetching}
            onClick={() => {
              if (shown) {
                onFetched(null);
                setFetchError(null);
              } else void fetchDetails();
            }}
          >
            {fetching ? (
              <LoaderCircle aria-hidden size={18} className="animate-spin" />
            ) : shown ? (
              <Undo2 aria-hidden size={18} />
            ) : (
              <RefreshCw aria-hidden size={18} />
            )}
          </Button>
        )
      }
      isFixed={!readable || item.duplicateOf !== null}
      option={option}
      onChange={onChange}
    />
  );
}
