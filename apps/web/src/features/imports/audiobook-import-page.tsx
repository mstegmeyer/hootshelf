import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Headphones } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "../../lib/format";
import type { Candidate } from "../books/queries";
import {
  audiobookLookedUp,
  audiobookPicked,
  type Fills,
  gapsLeft,
} from "./audiobook-lookups";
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
import { detailsOf, type RowLookup } from "./lookups";
import {
  type AudiobookItem,
  audiobookBatchQuery,
  importAudiobooks,
  lookUpAudiobook,
} from "./queries";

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

/**
 * Whether the button for all rows takes the audiobook: a title alone may be the
 * name of a file that is no catalogue's business.
 */
const canFetchUnasked = ({ book, gaps }: AudiobookItem) =>
  gaps.length > 0 && (book.isbn13 !== null || book.authors.length > 0);

export function AudiobookImportPage() {
  const { t } = useTranslation("imports");
  const queryClient = useQueryClient();
  const bookLine = useBookLine();
  const items = useInfiniteQuery(audiobookBatchQuery);
  const { lookups, lookUp, pick, forget, clear } = useLookups({
    queryKey: audiobookBatchQuery.queryKey,
    ask: lookUpAudiobook,
    lookedUp: audiobookLookedUp<Candidate>,
    picked: audiobookPicked<Candidate>,
    formatsOf: (_: AudiobookItem) => ["audio"],
  });
  const fetching = useFetchAll(lookUp);
  const [choosing, setChoosing] = useState<{
    item: AudiobookItem;
    candidates: Candidate[];
  } | null>(null);
  const problemText = useProblemText();
  return (
    <>
      <BatchPage
        kind="audiobooks"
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
        details={
          new Map(
            [...lookups].flatMap(([key, lookup]) => {
              const details = detailsOf(lookup);
              return details ? [[key, details]] : [];
            }),
          )
        }
        send={async (choice, { files, size }) =>
          (await importAudiobooks([{ ...choice, files, size }]))[0]
        }
        onCheckAgain={() => {
          clear();
          void queryClient.resetQueries({
            queryKey: audiobookBatchQuery.queryKey,
          });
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
              pendingText={t("audiobooks.pending", { count: missing.length })}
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
    </>
  );
}

function ItemRow({
  item,
  option,
  onChange,
  lookup,
  isWaiting,
  onFetch,
  onRevert,
  onChoose,
}: {
  item: AudiobookItem;
  option: Option;
  onChange: (option: Option) => void;
  lookup: RowLookup<Candidate, Fills> | null;
  /** Whether all rows are being fetched, one after another. */
  isWaiting: boolean;
  onFetch: () => void;
  onRevert: () => void;
  onChoose: (candidates: Candidate[]) => void;
}) {
  const { t } = useTranslation("audiobooks");
  const { t: tImports } = useTranslation("imports");
  const format = useFormat();
  const bookLine = useBookLine();
  const problemText = useProblemText();
  const { book, problem } = item;
  const files = [
    item.duration > 0 ? format.length(item.duration) : null,
    t("file.tracks", { count: item.files }),
    format.fileSize(item.size),
  ]
    .filter((text) => text !== null)
    .join(" · ");
  const isFixed = problem !== null && problem.code !== "format_exists";
  // Only a new book is completed; a book of the library keeps its details.
  const canFetch = option === "new" && item.gaps.length > 0;
  const shown = canFetch && lookup?.state === "found" ? lookup : null;
  const gaps = canFetch ? gapsLeft(item.gaps, shown?.details) : [];
  const line = bookLine({
    ...book,
    authors: book.authors.length
      ? book.authors
      : (shown?.details.authors ?? []),
  });

  return (
    <BatchRow
      item={item}
      icon={Headphones}
      coverUrl={shown?.coverPreviewUrl ?? item.coverUrl}
      title={book.subtitle ? `${book.title}: ${book.subtitle}` : book.title}
      badge={
        shown && gaps.length < item.gaps.length
          ? tImports("catalogues")
          : undefined
      }
      lines={[line, item.key, files].filter((text) => text !== "")}
      problem={
        <>
          {gaps.length > 0 && (
            <p className="text-[13px] text-ink-muted leading-[18px]">
              {tImports("audiobooks.missing", {
                gaps: format.list(
                  gaps.map((gap) => tImports(`audiobooks.gaps.${gap}`)),
                ),
              })}
            </p>
          )}
          {canFetch && lookup && (
            <LookupStatus
              lookup={lookup}
              title={book.title}
              onChoose={onChoose}
            />
          )}
          {problem && (
            <p className="text-[13px] text-danger leading-[18px]">
              {problemText(problem.code)}
            </p>
          )}
        </>
      }
      action={
        canFetch && (
          <FetchButton
            title={book.title}
            source={tImports("fetch.files")}
            isFetched={shown !== null}
            isFetching={lookup?.state === "fetching"}
            isDisabled={isWaiting}
            onFetch={onFetch}
            onRevert={onRevert}
          />
        )
      }
      isFixed={isFixed}
      option={option}
      onChange={onChange}
    />
  );
}
