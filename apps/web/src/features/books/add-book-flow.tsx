import {
  formatPath,
  fromIsoDate,
  isbnMatchOf,
  matchesToChoose,
  type PlanFile,
  planAddToMatch,
  todayIso,
} from "@hootshelf/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, api, unwrap } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { invalidate } from "../../lib/query-keys";
import { useChosenName } from "../contacts/person-picker";
import { readLatest, rememberPlace } from "../locations/latest";
import type { NewPlace } from "../locations/new-place";
import { locationsQuery } from "../locations/queries";
import { resolveSeriesPayload } from "../series/queries";
import type { SeriesSuggestion } from "../series/series-picker";
import type { Staged } from "../uploads/queries";
import { forgetUpload } from "../uploads/upload";
import { BookCover } from "./book-cover";
import { type BookFormValues, useBookErrorMessage } from "./book-form";
import { copyFormat } from "./copy-format";
import { type Ownership, type OwnershipKind, ownershipJson } from "./ownership";
import {
  attachUpload,
  type BookMatch,
  type Candidate,
  fetchBook,
  uploadCover,
} from "./queries";
import { StatusLine } from "./status-line";

/** The staged file as the plan reads it: an audiobook is the `audio` format. */
export const planFileOf = (file: Staged): PlanFile => ({
  id: file.id,
  format: file.kind === "audiobook" ? "audio" : (file.format ?? "epub"),
});

/** The book as it is sent; `coverUrl` and `sources` come from a lookup. */
export type BookPayload = Omit<BookFormValues, "sortAs" | "narrators"> & {
  /** Left out, the server takes them from an audiobook's files. */
  narrators?: string[];
  coverUrl?: string;
  sources?: Candidate["sources"];
  /** A series the lookup found that the library lacks: offered, not filled in. */
  seriesSuggestion?: SeriesSuggestion;
};

type Save = { note?: string } & (
  | { kind: "create"; payload: BookPayload; cover: File | null }
  | { kind: "match"; match: BookMatch; isbn13: string | null }
);

export const fromCandidate = (candidate: Candidate): BookPayload => ({
  title: candidate.title,
  subtitle: candidate.subtitle,
  authors: candidate.authors,
  description: candidate.description,
  pageCount: candidate.pageCount,
  publishedYear: candidate.publishedYear,
  language: candidate.language,
  genreId: candidate.genreId,
  // Taking over a series the library lacks would create it, so only a series
  // it already has is filled in.
  series: candidate.series?.id ? { id: candidate.series.id } : null,
  seriesPosition: candidate.series?.id ? candidate.series.position : null,
  seriesSuggestion:
    candidate.series && !candidate.series.id
      ? { name: candidate.series.name, position: candidate.series.position }
      : undefined,
  isbns: candidate.isbn13 ? [candidate.isbn13] : [],
  coverUrl: candidate.coverUrl ?? undefined,
  sources: candidate.sources,
});

export type AddBookFlow = ReturnType<typeof useAddBook>;

/** What an adding made, which is all that taking it back may remove. */
export type Made = {
  /** The book itself came into the library with it. */
  newBook: boolean;
  copyIds: string[];
  /** The file it came with, as it was stored. */
  files?: { id: string; createdAt: number }[];
  borrowed?: boolean;
  loanId?: string;
  wished?: boolean;
  /** The adding started it as "Reading". */
  started?: boolean;
};

const nothing: Made = { newBook: false, copyIds: [] };

/** A book that was added, with the confirmation to show. */
export type Added = {
  bookId: string;
  title: string;
  /** The book was on the user's list already and kept its reading status. */
  statusKept: boolean;
  /** The book was created but its cover was refused; `message` says so. */
  coverFailed?: boolean;
  message: string;
};

/** Whether a book starting as "Reading" leaves this status of it as it is. */
export const keepsStatus = (reading: BookMatch["reading"]) =>
  reading !== null && reading.status !== "want";

/** Starts a book of the library; false when its status stays as it is. */
async function startReading({ book, reading }: BookMatch) {
  if (keepsStatus(reading)) return false;
  try {
    await unwrap(
      api.reading.books[":bookId"].$put({
        param: { bookId: book.id },
        json: {
          status: "reading",
          date: todayIso(),
          ifCurrent: reading && { id: reading.id, status: reading.status },
        },
      }),
    );
    return true;
  } catch (error) {
    if (error instanceof ApiError && error.code === "reading_changed") {
      return false;
    }
    throw error;
  }
}

// What an attempt that failed has left behind, by book and choice: a second try
// adds only what is missing. Outside the card, which may be closed before the
// attempt ends; once a card that said the failure closes, it is forgotten.
const madeAlready = new Map<string, unknown>();
const unanswered = new Set<string>();

/**
 * The ownership (with the remembered shelf) and saving: either creating a new
 * book (`POST /books`) or adding to a matched book through that book's own
 * routes.
 */
export function useAddBook({
  own,
  file,
  start,
  initial,
  onAdded,
}: {
  /** Preselects how the book is owned; "In our library" otherwise. */
  own?: OwnershipKind;
  /** An e-book or audiobook the book is added with, instead of an ownership. */
  file?: Staged;
  /** The book starts as "Reading" today. */
  start?: boolean;
  /** What the book before was added with. */
  initial?: Partial<Ownership>;
  onAdded: (added: Added) => void;
}) {
  const { t } = useTranslation("books");
  const queryClient = useQueryClient();
  const errorMessage = useBookErrorMessage();
  const { data: locations } = useQuery(locationsQuery);
  const [ownership, setOwnership] = useState<Ownership>(() => ({
    kind: own ?? "library",
    locationId: readLatest()[0] ?? "",
    format: "",
    person: null,
    dueOn: "",
    ...initial,
    ...(own && { kind: own }),
  }));
  const newPlace: NewPlace = useRef(undefined);
  const [personMissing, setPersonMissing] = useState(false);
  const personName = useChosenName(ownership.person);
  // A remembered location may have been deleted since.
  const current = {
    ...ownership,
    locationId: locations?.some((l) => l.id === ownership.locationId)
      ? ownership.locationId
      : "",
  };

  const ready = () => {
    if (!file && current.kind === "borrowed" && !personName) {
      setPersonMissing(true);
      return false;
    }
    return true;
  };

  const finish = async (added: Added) => {
    if (file) forgetUpload(file.id);
    rememberPlace(sentTo.current);
    await invalidate(queryClient, "bookAdded");
    onAdded(added);
  };

  const sentTo = useRef("");
  const isShown = useRef(true);
  const said = useRef(new Set<string>());
  useEffect(() => {
    isShown.current = true;
    return () => {
      isShown.current = false;
      for (const key of said.current) madeAlready.delete(key);
    };
  }, []);
  const add = async (request: Save) => {
    // A place still being made counts as chosen.
    const made = current.kind === "library" ? await newPlace.current : null;
    const chosen = { ...current, locationId: made ?? current.locationId };
    sentTo.current = chosen.locationId;
    if (request.kind === "create") {
      const { series, seriesPosition, ...rest } = request.payload;
      const seriesFields = await resolveSeriesPayload(
        queryClient,
        series,
        seriesPosition,
      );
      const goes = ownershipJson(chosen);
      const { note } = request;
      const book = await unwrap(
        api.books.$post({
          json: {
            ...rest,
            ...seriesFields,
            ...(file
              ? { upload: file.id }
              : "copy" in goes && goes.copy && note
                ? { copy: { ...goes.copy, note } }
                : goes),
            ...(start ? { startedOn: todayIso() } : {}),
          },
        }),
      );
      // The book exists now, so a refused cover is no failed add.
      let coverError: string | undefined;
      if (request.cover) {
        try {
          await uploadCover(book.id, request.cover);
        } catch (error) {
          coverError = errorMessage(
            error instanceof Error ? error : new Error(String(error)),
          );
        }
      }
      return {
        bookId: book.id,
        title: book.title,
        statusKept: false,
        coverError,
        made: {
          newBook: true,
          copyIds: book.copies.map((copy) => copy.id),
          files:
            file && book.files.map(({ id, createdAt }) => ({ id, createdAt })),
          borrowed: "borrowedFrom" in ownershipJson(chosen),
          wished: chosen.kind === "reading-list",
          started: start,
        } satisfies Made as Made,
      };
    }

    const plan = planAddToMatch(request.match, {
      file: file && planFileOf(file),
      ownership: {
        ...chosen,
        locationId: chosen.locationId || null,
        format: copyFormat(chosen.format),
        dueOn: chosen.dueOn || null,
      },
      isbn13: request.isbn13,
      today: todayIso(),
    });
    if (plan.patchIsbns) {
      await unwrap(
        api.books[":id"].$patch({
          param: { id: request.match.book.id },
          json: { isbns: plan.patchIsbns },
        }),
      );
    }
    const { action } = plan;
    if (action.kind === "file") {
      const updated = await attachUpload(
        action.bookId,
        action.upload,
        action.replace,
      );
      return {
        bookId: action.bookId,
        title: updated.title,
        statusKept: false,
        made: nothing,
      };
    }
    if (action.kind === "copy") {
      const had = new Set(request.match.copies.map((copy) => copy.id));
      // A lost answer says nothing: the copy may be there already.
      const arrived = unanswered.has(action.bookId)
        ? await fetchBook(action.bookId).then((book) =>
            book.copies.some(
              (copy) =>
                !had.has(copy.id) &&
                (copy.location?.id ?? null) === action.locationId &&
                copy.format === action.format,
            )
              ? book
              : undefined,
          )
        : undefined;
      unanswered.add(action.bookId);
      const updated =
        arrived ??
        (await unwrap(
          api.books[":id"].copies.$post({
            param: { id: action.bookId },
            json: {
              locationId: action.locationId,
              format: action.format,
              ...(request.note ? { note: request.note } : {}),
            },
          }),
        ));
      unanswered.delete(action.bookId);
      return {
        bookId: action.bookId,
        title: updated.title,
        statusKept: false,
        made: {
          newBook: false,
          copyIds: updated.copies
            .map((copy) => copy.id)
            .filter((id) => !had.has(id)),
        },
      };
    }
    if (action.kind === "borrowed") {
      const loan = await unwrap(
        api.loans.borrowed.$post({
          json: {
            bookId: action.bookId,
            contact: action.contact,
            startedOn: action.startedOn,
            dueOn: action.dueOn,
          },
        }),
      );
      return {
        bookId: request.match.book.id,
        title: request.match.book.title,
        statusKept: false,
        made: { ...nothing, loanId: loan.id },
      };
    }
    // Starting it replaces "want to read".
    if (action.kind === "want" && !start) {
      try {
        await unwrap(
          api.reading.books[":bookId"].$put({
            param: { bookId: action.bookId },
            json: {
              status: "want",
              date: action.date,
              ifCurrent: null,
            },
          }),
        );
        return {
          bookId: request.match.book.id,
          title: request.match.book.title,
          statusKept: false,
          made: { ...nothing, wished: true },
        };
      } catch (error) {
        if (error instanceof ApiError && error.code === "reading_changed") {
          return {
            bookId: request.match.book.id,
            title: request.match.book.title,
            statusKept: true,
            made: nothing,
          };
        }
        throw error;
      }
    }
    return {
      bookId: request.match.book.id,
      title: request.match.book.title,
      statusKept: true,
      made: nothing,
    };
  };

  const save = useMutation({
    mutationFn: async (request: Save) => {
      // A new book is started by the request that creates it.
      if (request.kind !== "match") return add(request);
      const { kind, locationId, format } = current;
      const key = `${request.match.book.id} ${kind} ${locationId} ${format}`;
      const result =
        (madeAlready.get(key) as Awaited<ReturnType<typeof add>> | undefined) ??
        (await add(request));
      madeAlready.delete(key);
      if (!start) return result;
      madeAlready.set(key, result);
      const started = await startReading(request.match).catch((error) => {
        if (isShown.current) said.current.add(key);
        throw error;
      });
      madeAlready.delete(key);
      return {
        ...result,
        statusKept: !started,
        made: { ...result.made, started },
      };
    },
    onSuccess: (result) => {
      const { bookId, title, statusKept } = result;
      const coverError = "coverError" in result ? result.coverError : undefined;
      return finish({
        bookId,
        title,
        statusKept,
        coverFailed: coverError !== undefined,
        message: coverError
          ? t("add.coverFailed", { title, reason: coverError })
          : statusKept
            ? t("add.statusKept", { title })
            : t("add.added", { title }),
      });
    },
  });

  return {
    ownership: current,
    newPlace,
    setOwnership: (value: Ownership) => {
      setOwnership(value);
      setPersonMissing(false);
    },
    personMissing,
    /** Starts the new copy's format from what a lookup found. */
    prefillFormat: (candidate: Candidate | null) =>
      setOwnership((value) => ({ ...value, format: candidate?.format ?? "" })),
    create: (payload: BookPayload, cover: File | null) => {
      if (ready()) save.mutate({ kind: "create", payload, cover });
    },
    addToMatch: (match: BookMatch, isbn13: string | null) => {
      if (ready()) save.mutate({ kind: "match", match, isbn13 });
    },
    /** False, with `personMissing`, while somebody has yet to be chosen. */
    ready,
    send: save.mutateAsync,
    reset: () => save.reset(),
    isPending: save.isPending,
    error: save.error,
  };
}

/** A book the library already has, with what the household has of it. */
export function MatchCard({
  match,
  onOpenBook,
}: {
  match: BookMatch;
  onOpenBook?: () => void;
}) {
  const { t } = useTranslation(["books", "reading"]);
  const format = useFormat();
  const { book, copies, files, borrowed, reading } = match;
  const fileLabels = files.map((file) =>
    file.format === "audio"
      ? t("books:audiobook.title")
      : file.format.toUpperCase(),
  );
  const hasNothingOwned =
    copies.length === 0 && files.length === 0 && !borrowed;

  return (
    <div className="flex gap-4 rounded-xl border border-border bg-raised p-4">
      <BookCover
        id={book.id}
        title={book.title}
        authors={book.authors}
        imageUrl={book.thumbnailUrl}
        size="small"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-semibold font-serif text-lg leading-6">
          {book.title}
        </span>
        {book.authors.length > 0 && (
          <span className="text-sm">{book.authors.join(", ")}</span>
        )}
        {hasNothingOwned && (
          <span className="text-[13px] text-ink-muted">
            {t("books:duplicate.noCopies")}
          </span>
        )}
        {copies.length > 0 && (
          <ul className="mt-1 text-[13px] text-ink-muted leading-[18px]">
            {copies.map((copy) => (
              <li key={copy.id}>
                {copy.loan ? (
                  <StatusLine
                    icon="lent"
                    label={t("books:copies.lentTo", {
                      name: copy.loan.contactName,
                      date: format.date(fromIsoDate(copy.loan.startedOn)),
                    })}
                  >
                    {t("books:copies.since", {
                      name: copy.loan.contactName,
                      date: format.date(fromIsoDate(copy.loan.startedOn)),
                    })}
                  </StatusLine>
                ) : copy.location ? (
                  <StatusLine icon="location">
                    {formatPath(copy.location.path)}
                  </StatusLine>
                ) : (
                  t("books:copies.noLocation")
                )}
              </li>
            ))}
          </ul>
        )}
        {fileLabels.length > 0 && (
          <span className="text-[13px] text-ink-muted leading-[18px]">
            {fileLabels.join(" · ")}
          </span>
        )}
        {borrowed && (
          <span className="text-[13px] text-ink-muted leading-[18px]">
            {t("books:duplicate.borrowedFrom", {
              name: borrowed.contactName,
              date: format.date(fromIsoDate(borrowed.startedOn)),
            })}
          </span>
        )}
        {reading && (
          <span className="text-[13px] text-ink-muted leading-[18px]">
            {t("books:duplicate.reading", {
              status: t(`reading:statuses.${reading.status}`),
            })}
          </span>
        )}
        <Link
          to="/books/$bookId"
          params={{ bookId: book.id }}
          onClick={onOpenBook}
          className="mt-auto pt-1 text-[13px]"
        >
          {t("books:duplicate.open")}
        </Link>
      </div>
    </div>
  );
}

/**
 * Shown when a lookup or upload matches one or more books in the library:
 * either an exact ISBN match (can only add to it) or title-and-author matches
 * (choose between adding to one of them and creating a separate book).
 */
export function MatchesChoice({
  matches,
  selectedId,
  onSelect,
  hasIsbn,
  onOpenBook,
}: {
  matches: BookMatch[];
  /** The match chosen to add to, or null to create a separate book. */
  selectedId: string | null;
  onSelect: (bookId: string | null) => void;
  hasIsbn: boolean;
  onOpenBook?: () => void;
}) {
  const { t } = useTranslation("books");
  const headingId = useId();
  const isbnMatch = isbnMatchOf(matches);
  if (isbnMatch) {
    const owned = isbnMatch.copies.length > 0 || isbnMatch.files.length > 0;
    return (
      <section aria-labelledby={headingId} className="flex flex-col gap-3">
        <h3 id={headingId} className="font-semibold text-base">
          {owned ? t("duplicate.title") : t("duplicate.knownTitle")}
        </h3>
        <MatchCard match={isbnMatch} onOpenBook={onOpenBook} />
      </section>
    );
  }

  const choices = matchesToChoose(matches);
  if (choices.length === 0) return null;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h3 id={headingId} className="font-semibold text-base">
        {t("same.title")}
      </h3>
      <p className="text-sm">
        {hasIsbn ? t("same.text") : t("same.textNoIsbn")}
      </p>
      <div className="flex flex-col gap-3">
        {choices.map((match) => (
          <div key={match.book.id} className="flex flex-col gap-2">
            <label className="flex cursor-pointer items-center gap-2.5 font-medium text-sm">
              <input
                type="radio"
                name="match-choice"
                checked={selectedId === match.book.id}
                onChange={() => onSelect(match.book.id)}
                className="size-[18px] shrink-0 accent-accent"
              />
              <span>
                {choices.length > 1
                  ? `${t("same.attach")}: ${match.book.title}`
                  : t("same.attach")}
              </span>
            </label>
            <MatchCard match={match} onOpenBook={onOpenBook} />
          </div>
        ))}
        <label className="flex cursor-pointer items-center gap-2.5 font-medium text-sm">
          <input
            type="radio"
            name="match-choice"
            checked={selectedId === null}
            onChange={() => onSelect(null)}
            className="size-[18px] shrink-0 accent-accent"
          />
          <span>{t("same.separate")}</span>
        </label>
      </div>
    </section>
  );
}
