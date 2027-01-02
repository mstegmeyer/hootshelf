import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BookOpen } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "../../lib/format";
import { CoverPicker } from "../books/cover-picker";
import type { Candidate } from "../books/queries";
import { BatchPage, BatchRow, useBookLine } from "./batch-page";
import type { Option } from "./choices";
import { EditionDialog } from "./edition-dialog";
import {
  FetchAll,
  FetchButton,
  isUnfetched,
  LookupStatus,
  useFetchAll,
  useLookups,
} from "./lookup-tools";
import {
  detailsOf,
  lookedUp,
  picked,
  type RowLookup,
  withCover,
} from "./lookups";
import { type BatchItem, batchQuery, importItems, lookUpItem } from "./queries";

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

type FoundLookup = Extract<RowLookup, { state: "found" }>;

/** The cover the row has unless the user chooses another. */
function currentCoverOf(item: BatchItem, lookup: FoundLookup) {
  const previewUrl = lookup.coverPreviewUrl ?? item.coverUrl;
  return previewUrl ? { previewUrl, url: lookup.details.coverUrl } : null;
}

export function ImportPage() {
  const { t } = useTranslation("imports");
  const queryClient = useQueryClient();
  const bookLine = useBookLine();
  const items = useInfiniteQuery(batchQuery);
  const { lookups, lookUp, pick, keep, forget, clear } = useLookups({
    queryKey: batchQuery.queryKey,
    ask: lookUpItem,
    lookedUp: lookedUp<Candidate>,
    picked: picked<Candidate>,
    formatsOf: (item: BatchItem) => item.files.map(({ format }) => format),
  });
  const fetching = useFetchAll(lookUp);
  const [choosing, setChoosing] = useState<{
    item: BatchItem;
    candidates: Candidate[];
  } | null>(null);
  const [coverOf, setCoverOf] = useState<{
    item: BatchItem;
    lookup: FoundLookup;
  } | null>(null);
  const problemText = useProblemText();

  const hasSomeInAudiobookFolder = items.data?.pages.some((page) =>
    page.items.some((item) => item.importFolder === "audiobook"),
  );

  return (
    <>
      <BatchPage
        kind="ebooks"
        title={t("title")}
        subtitle={t("subtitle")}
        empty={t("empty")}
        note={hasSomeInAudiobookFolder ? t("inAudiobookFolder") : undefined}
        items={items}
        details={
          new Map(
            [...lookups].flatMap(([key, lookup]) => {
              const details = detailsOf(lookup);
              return details ? [[key, details]] : [];
            }),
          )
        }
        send={async (choice) => (await importItems([choice]))[0]}
        onCheckAgain={() => {
          clear();
          void queryClient.resetQueries({ queryKey: batchQuery.queryKey });
        }}
        problemText={problemText}
        isBusy={fetching.progress !== null}
        tools={(newBooks) => {
          const missing = newBooks.filter(
            (item) =>
              isUnfetched(lookups.get(item.key)) && canFetchUnasked(item),
          );
          return (
            <FetchAll
              missing={missing}
              pendingText={t("fetch.pending", { count: missing.length })}
              fetching={fetching}
            />
          );
        }}
        renderItem={(item, option, onChange) => (
          <ItemRow
            item={item}
            option={option}
            onChange={onChange}
            lookup={lookups.get(item.key) ?? null}
            isWaiting={fetching.progress !== null}
            onFetch={async () => {
              const lookup = await lookUp(item);
              if (lookup.state === "unsure") {
                setChoosing({ item, candidates: lookup.candidates });
              }
            }}
            onRevert={() => forget(item.key)}
            onChoose={(candidates) => setChoosing({ item, candidates })}
            onCover={(lookup) => setCoverOf({ item, lookup })}
          />
        )}
      />
      {choosing && (
        <EditionDialog
          book={choosing.item.book}
          description={[choosing.item.book.title, bookLine(choosing.item.book)]
            .filter(Boolean)
            .join(" · ")}
          candidates={choosing.candidates}
          onPick={(candidate) => {
            void pick(choosing.item, candidate, choosing.candidates);
            setChoosing(null);
          }}
          onClose={() => setChoosing(null)}
        />
      )}
      {coverOf && (
        <CoverPicker
          open
          onOpenChange={() => setCoverOf(null)}
          isbns={coverOf.lookup.coverIsbn ? [coverOf.lookup.coverIsbn] : []}
          language={coverOf.lookup.details.language}
          title={coverOf.lookup.details.title}
          authors={coverOf.lookup.details.authors}
          currentCover={currentCoverOf(coverOf.item, coverOf.lookup)}
          picked={coverOf.lookup.cover}
          canUpload={false}
          onUse={(cover) => {
            keep(
              coverOf.item.key,
              withCover(
                coverOf.lookup,
                cover && "url" in cover ? cover : undefined,
              ),
            );
            setCoverOf(null);
          }}
        />
      )}
    </>
  );
}

/**
 * Whether the button for all rows takes the book: a title alone may be the
 * name of a file that is no catalogue's business.
 */
const canFetchUnasked = ({ book }: BatchItem) =>
  book.isbns.length > 0 || book.authors.length > 0;

function ItemRow({
  item,
  option,
  onChange,
  lookup,
  isWaiting,
  onFetch,
  onRevert,
  onChoose,
  onCover,
}: {
  item: BatchItem;
  option: Option;
  onChange: (option: Option) => void;
  lookup: RowLookup | null;
  /** Whether all rows are being fetched, one after another. */
  isWaiting: boolean;
  onFetch: () => void;
  onRevert: () => void;
  onChoose: (candidates: Candidate[]) => void;
  onCover: (lookup: FoundLookup) => void;
}) {
  const { t } = useTranslation("imports");
  const format = useFormat();
  const bookLine = useBookLine();
  const problemText = useProblemText();
  const readable = item.files.every((file) => file.format !== null);
  const isNew = option === "new";
  // Fetched details only go with a new book; a book of the library keeps its own.
  const shown = isNew && lookup?.state === "found" ? lookup : null;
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

  return (
    <BatchRow
      item={item}
      icon={BookOpen}
      coverUrl={
        shown?.cover?.previewUrl ?? shown?.coverPreviewUrl ?? item.coverUrl
      }
      onCover={shown ? () => onCover(shown) : undefined}
      title={book.subtitle ? `${book.title}: ${book.subtitle}` : book.title}
      badge={
        shown ? t("catalogues") : item.fromCalibre ? t("calibre") : undefined
      }
      lines={details ? [details, files] : [files]}
      problem={
        <>
          {isNew && lookup && (
            <LookupStatus
              lookup={lookup}
              title={item.book.title}
              onChoose={onChoose}
            />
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
        readable &&
        isNew && (
          <FetchButton
            title={item.book.title}
            source={item.fromCalibre ? "Calibre" : t("fetch.files")}
            isFetched={shown !== null}
            isFetching={lookup?.state === "fetching"}
            isDisabled={isWaiting}
            onFetch={onFetch}
            onRevert={onRevert}
          />
        )
      }
      isFixed={!readable || item.duplicateOf !== null}
      option={option}
      onChange={onChange}
    />
  );
}
