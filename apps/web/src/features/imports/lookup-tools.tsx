import {
  type InfiniteData,
  type QueryKey,
  useQueryClient,
} from "@tanstack/react-query";
import { LoaderCircle, RefreshCw, Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { useFormat } from "../../lib/format";
import { type Candidate, lookupIsbn } from "../books/queries";
import {
  type Answer,
  fetchEach,
  type Proposed,
  type RowLookup,
  withMatches,
} from "./lookups";

// What the import pages share about looking their rows up in the catalogues.

type Item = Proposed<Candidate["matches"][number]> & { key: string };

/** The rows' lookups in the catalogues, and what they change in the list. */
export function useLookups<T extends Item, D>({
  queryKey,
  ask,
  lookedUp,
  picked,
  formatsOf,
}: {
  /** The list's, an infinite query. */
  queryKey: QueryKey;
  ask: (key: string) => Promise<Answer<Candidate>>;
  /** What the answer means for the row. */
  lookedUp: (item: T, answer: Answer<Candidate>) => RowLookup<Candidate, D>;
  /** What the edition the user picked means for it, with its lookup by ISBN. */
  picked: (
    item: T,
    candidate: Candidate,
    full: Candidate | null,
    candidates: Candidate[],
  ) => RowLookup<Candidate, D>;
  /** The formats of the row's files, of which a book has one each. */
  formatsOf: (item: T) => (string | null)[];
}) {
  const queryClient = useQueryClient();
  const [lookups, setLookups] = useState(
    new Map<string, RowLookup<Candidate, D>>(),
  );

  const set = (key: string, lookup: RowLookup<Candidate, D> | null) =>
    setLookups((current) => {
      const next = new Map(current);
      if (lookup) next.set(key, lookup);
      else next.delete(key);
      return next;
    });
  const offer = (key: string, found: Candidate) =>
    queryClient.setQueryData<InfiniteData<{ items: T[] }>>(
      queryKey,
      (data) =>
        data && {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items: page.items.map((item) =>
              item.key === key
                ? withMatches(item, found, formatsOf(item))
                : item,
            ),
          })),
        },
    );

  /** Looks the row up; an error of the catalogues becomes its result. */
  const lookUp = async (item: T): Promise<RowLookup<Candidate, D>> => {
    set(item.key, { state: "fetching" });
    let lookup: RowLookup<Candidate, D>;
    try {
      const answer = await ask(item.key);
      lookup = lookedUp(item, answer);
      if (answer.match) offer(item.key, answer.match);
    } catch {
      lookup = { state: "failed", reason: "unavailable" };
    }
    set(item.key, lookup);
    return lookup;
  };

  const pick = async (
    item: T,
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

/** Whether the button for all rows still has to look this one up. */
export const isUnfetched = (lookup: RowLookup<unknown, unknown> | undefined) =>
  !lookup || (lookup.state === "failed" && lookup.reason === "unavailable");

/** Looks many rows up, one after another, until done or stopped. */
export function useFetchAll<T>(
  lookUp: (item: T) => Promise<RowLookup<unknown, unknown>>,
) {
  const [progress, setProgress] = useState<{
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
  const start = async (missing: T[]) => {
    stop.current = false;
    let done = 0;
    setProgress({ done, total: missing.length });
    await fetchEach(
      missing,
      async (item) => {
        const lookup = await lookUp(item);
        done += 1;
        setProgress({ done, total: missing.length });
        return !isUnfetched(lookup);
      },
      () => stop.current,
    );
    setProgress(null);
  };
  return {
    progress,
    start,
    stop: () => {
      stop.current = true;
    },
  };
}

/** Fetches the details of all books that lack them, with a stop. */
export function FetchAll<T>({
  missing,
  pendingText,
  fetching: { progress, start, stop },
}: {
  missing: T[];
  pendingText: string;
  fetching: ReturnType<typeof useFetchAll<T>>;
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
          : pendingText}
      </p>
      {progress ? (
        <Button variant="secondary" onClick={stop}>
          {t("fetch.stop")}
        </Button>
      ) : (
        <Button variant="secondary" onClick={() => void start(missing)}>
          <RefreshCw aria-hidden size={16} />
          {t("fetch.start")}
        </Button>
      )}
    </div>
  );
}

function statusOf(lookup: RowLookup<Candidate, unknown>) {
  switch (lookup.state) {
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

/**
 * What a row says about its lookup, always with a way to another book: also an
 * ISBN may be wrong.
 */
export function LookupStatus({
  lookup,
  title,
  onChoose,
}: {
  lookup: RowLookup<Candidate, unknown>;
  title: string;
  onChoose: (candidates: Candidate[]) => void;
}) {
  const { t } = useTranslation("imports");
  const status = statusOf(lookup);
  if (!status) return null;
  return (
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
        aria-label={`${t(status.action)}: ${title}`}
        onClick={() => onChoose(status.candidates)}
        className="cursor-pointer font-semibold text-accent underline hover:text-accent-hover"
      >
        {t(status.action)}
      </button>
    </p>
  );
}

/** Fetches a row's details, or goes back to those of its files. */
export function FetchButton({
  title,
  source,
  isFetched,
  isFetching,
  isDisabled,
  onFetch,
  onRevert,
}: {
  title: string;
  /** Where the details come from that it goes back to. */
  source: string;
  isFetched: boolean;
  isFetching: boolean;
  isDisabled: boolean;
  onFetch: () => void;
  onRevert: () => void;
}) {
  const { t } = useTranslation("imports");
  const label = isFetched
    ? t("fetch.revert", { source })
    : t("fetch.action", { title });
  return (
    <Button
      variant="ghost"
      className="size-10 shrink-0 p-0 text-accent hover:text-accent-hover"
      aria-label={label}
      title={label}
      disabled={isFetching || isDisabled}
      onClick={isFetched ? onRevert : onFetch}
    >
      {isFetching ? (
        <LoaderCircle aria-hidden size={18} className="animate-spin" />
      ) : isFetched ? (
        <Undo2 aria-hidden size={18} />
      ) : (
        <RefreshCw aria-hidden size={18} />
      )}
    </Button>
  );
}
