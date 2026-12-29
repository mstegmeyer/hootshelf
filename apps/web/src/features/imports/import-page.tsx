import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BookOpen, LoaderCircle, RefreshCw, Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { useFormat } from "../../lib/format";
import { CoverPicker } from "../books/cover-picker";
import { type Candidate, lookupIsbn } from "../books/queries";
import { BatchPage, BatchRow, useBookLine } from "./batch-page";
import type { Option } from "./choices";
import { EditionDialog } from "./edition-dialog";
import {
  detailsOf,
  fetchEach,
  lookedUp,
  picked,
  type RowLookup,
  withCover,
  withMatches,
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

/** The rows' lookups in the catalogues, and what they change in the list. */
function useLookups() {
  const queryClient = useQueryClient();
  const [lookups, setLookups] = useState(new Map<string, RowLookup>());

  const set = (key: string, lookup: RowLookup | null) =>
    setLookups((current) => {
      const next = new Map(current);
      if (lookup) next.set(key, lookup);
      else next.delete(key);
      return next;
    });
  const offer = (key: string, found: Candidate) =>
    queryClient.setQueryData(
      batchQuery.queryKey,
      (data) =>
        data && {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items: page.items.map((item) =>
              item.key === key ? withMatches(item, found) : item,
            ),
          })),
        },
    );

  /** Looks the row up; an error of the catalogues becomes its result. */
  const lookUp = async (item: BatchItem): Promise<RowLookup> => {
    set(item.key, { state: "fetching" });
    let lookup: RowLookup;
    try {
      const answer = await lookUpItem(item.key);
      lookup = lookedUp(item, answer);
      if (answer.match) offer(item.key, answer.match);
    } catch {
      lookup = { state: "failed", reason: "unavailable" };
    }
    set(item.key, lookup);
    return lookup;
  };

  const pick = async (
    item: BatchItem,
    candidate: Candidate,
    candidates: Candidate[],
  ) => {
    set(item.key, { state: "fetching" });
    // Without its lookup, the edition has what the search says.
    const full = candidate.isbn13
      ? await lookupIsbn(candidate.isbn13).catch(() => null)
      : null;
    set(item.key, picked(item, candidate, full, candidates));
    offer(item.key, candidate);
  };

  return {
    lookups,
    lookUp,
    pick,
    keep: set,
    forget: (key: string) => set(key, null),
    clear: () => setLookups(new Map()),
  };
}

export function ImportPage() {
  const { t } = useTranslation("imports");
  const queryClient = useQueryClient();
  const bookLine = useBookLine();
  const items = useInfiniteQuery(batchQuery);
  const { lookups, lookUp, pick, keep, forget, clear } = useLookups();
  const [choosing, setChoosing] = useState<{
    item: BatchItem;
    candidates: Candidate[];
  } | null>(null);
  const [coverOf, setCoverOf] = useState<{
    item: BatchItem;
    lookup: FoundLookup;
  } | null>(null);
  const [fetching, setFetching] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const stop = useRef(false);
  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );
  const problemText = useProblemText();

  const hasSomeInAudiobookFolder = items.data?.pages.some((page) =>
    page.items.some((item) => item.importFolder === "audiobook"),
  );

  const fetchAll = async (missing: BatchItem[]) => {
    stop.current = false;
    let done = 0;
    setFetching({ done, total: missing.length });
    await fetchEach(
      missing,
      async (item) => {
        const lookup = await lookUp(item);
        done += 1;
        setFetching({ done, total: missing.length });
        return !(lookup.state === "failed" && lookup.reason === "unavailable");
      },
      () => stop.current,
    );
    setFetching(null);
  };

  return (
    <>
      <BatchPage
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
        isBusy={fetching !== null}
        tools={(newBooks) => (
          <FetchAll
            missing={newBooks.filter((item) => {
              const lookup = lookups.get(item.key);
              return lookup
                ? lookup.state === "failed" && lookup.reason === "unavailable"
                : canFetchUnasked(item);
            })}
            progress={fetching}
            onStart={(missing) => void fetchAll(missing)}
            onStop={() => {
              stop.current = true;
            }}
          />
        )}
        renderItem={(item, option, onChange) => (
          <ItemRow
            item={item}
            option={option}
            onChange={onChange}
            lookup={lookups.get(item.key) ?? null}
            isWaiting={fetching !== null}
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
          item={choosing.item}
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

/** Fetches the details of all new books that have none yet, with a stop. */
function FetchAll({
  missing,
  progress,
  onStart,
  onStop,
}: {
  missing: BatchItem[];
  progress: { done: number; total: number } | null;
  onStart: (missing: BatchItem[]) => void;
  onStop: () => void;
}) {
  const { t } = useTranslation("imports");
  const format = useFormat();
  if (!progress && missing.length === 0) return null;
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
      <p className="text-sm">
        {progress
          ? t("fetch.running", {
              done: format.number(progress.done),
              total: format.number(progress.total),
            })
          : t("fetch.pending", { count: missing.length })}
      </p>
      {progress ? (
        <Button variant="secondary" onClick={onStop}>
          {t("fetch.stop")}
        </Button>
      ) : (
        <Button variant="secondary" onClick={() => onStart(missing)}>
          <RefreshCw aria-hidden size={16} />
          {t("fetch.start")}
        </Button>
      )}
    </div>
  );
}

/**
 * What a row says about its lookup, always with a way to another book: also an
 * ISBN may be wrong.
 */
function statusOf(lookup: RowLookup | null) {
  switch (lookup?.state) {
    case "found":
      return {
        text: foundText[lookup.by],
        isError: false,
        action: "fetch.chooseAnother",
        candidates: lookup.candidates,
        otherBook: lookup.otherBook,
      } as const;
    case "unsure":
      return {
        text: "fetch.unsure",
        isError: false,
        action: "fetch.choose",
        candidates: lookup.candidates,
        otherBook: lookup.otherBook,
      } as const;
    case "failed":
      return {
        text: `fetch.${lookup.reason}`,
        isError: true,
        action: "fetch.choose",
        candidates: [] as Candidate[],
        otherBook: undefined,
      } as const;
    default:
      return null;
  }
}

const foundText = {
  isbn: "fetch.byIsbn",
  title: "fetch.byTitle",
  user: null,
} as const;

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
  const fetching = lookup?.state === "fetching";
  // Fetched details only go with a new book; a book of the library keeps its own.
  const shown = isNew && lookup?.state === "found" ? lookup : null;
  const status = isNew ? statusOf(lookup) : null;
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
      onCover={shown?.coverIsbn ? () => onCover(shown) : undefined}
      title={book.subtitle ? `${book.title}: ${book.subtitle}` : book.title}
      badge={
        shown ? t("catalogues") : item.fromCalibre ? t("calibre") : undefined
      }
      lines={details ? [details, files] : [files]}
      problem={
        <>
          {status && (
            <p className="text-[13px] leading-[18px]">
              {status.otherBook &&
                `${t("fetch.otherBook", { title: status.otherBook })} `}
              {status.text && (
                <span className={status.isError ? "text-danger" : undefined}>
                  {t(status.text)}
                </span>
              )}{" "}
              <button
                type="button"
                aria-label={`${t(status.action)}: ${item.book.title}`}
                onClick={() => onChoose(status.candidates)}
                className="cursor-pointer font-semibold text-accent underline hover:text-accent-hover"
              >
                {t(status.action)}
              </button>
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
        readable &&
        isNew && (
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
            disabled={fetching || isWaiting}
            onClick={shown ? onRevert : onFetch}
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
