import { type PlanFile, planAddToMatch, todayIso } from "@hootshelf/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ApiError, api, unwrap } from "../../lib/api";
import { invalidate } from "../../lib/query-keys";
import { randomId } from "../../lib/random-id";
import { useChosenName } from "../contacts/person-picker";
import { readLatest, rememberPlace } from "../locations/latest";
import type { NewPlace } from "../locations/new-place";
import { locationsQuery } from "../locations/queries";
import { resolveSeriesPayload } from "../series/queries";
import type { SeriesSuggestion } from "../series/series-picker";
import type { Staged } from "../uploads/queries";
import { forgetUpload } from "../uploads/upload";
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

/** The staged file as the plan reads it: an audiobook is the `audio` format. */
const planFileOf = (file: Staged): PlanFile => ({
  id: file.id,
  format: file.kind === "audiobook" ? "audio" : (file.format ?? "epub"),
});

/** The book as it is sent; `coverUrl` and `sources` come from a lookup. */
type BookPayload = Omit<BookFormValues, "sortAs" | "narrators"> & {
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
}: {
  /** Preselects how the book is owned; "In our library" otherwise. */
  own?: OwnershipKind;
  /** An e-book or audiobook the book is added with, instead of an ownership. */
  file?: Staged;
  /** The book starts as "Reading" today. */
  start?: boolean;
  /** What the book before was added with. */
  initial?: Partial<Ownership>;
}) {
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

  const finish = async () => {
    if (file) forgetUpload(file.id);
    rememberPlace(sentTo.current);
    await invalidate(queryClient, "bookAdded");
  };

  const sentTo = useRef("");
  // One id for the same choices: sent again, the server answers with the loan.
  const sentLoan = useRef<{ choices: string; id: string }>(null);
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
      const json = {
        bookId: action.bookId,
        contact: action.contact,
        startedOn: action.startedOn,
        dueOn: action.dueOn,
      };
      const choices = JSON.stringify(json);
      if (sentLoan.current?.choices !== choices)
        sentLoan.current = { choices, id: randomId() };
      const loan = await unwrap(
        api.loans.borrowed.$post({
          json: { ...json, id: sentLoan.current.id },
        }),
      );
      // After an Undo the same choices are a new loan.
      sentLoan.current = null;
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
    onSuccess: finish,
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
    /** False, with `personMissing`, while somebody has yet to be chosen. */
    ready,
    send: save.mutateAsync,
  };
}
