import { useMutation } from "@tanstack/react-query";
import Storage from "expo-sqlite/kv-store";
import type { InferRequestType, InferResponseType } from "hono/client";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { listLocations } from "../../data/locations.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useChosenName } from "../contacts/person-picker.tsx";
import {
  type Api,
  ApiError,
  callServer,
  useErrorMessage,
} from "../server/call.ts";
import { refresh } from "../sync/refresh.ts";
import { type Ownership, ownershipJson } from "./ownership.tsx";

// Adding a book, shared by the scanner, the Add sheet and the To add list,
// as the web's add-book-flow.

/** A book found in the catalogues. */
export type Candidate = InferResponseType<
  Api["metadata"]["isbn"][":isbn"]["$get"],
  200
>;

type AddRequest = InferRequestType<Api["books"]["$post"]>["json"];

/** The book as it is sent; `coverUrl` and `sources` come from a lookup. */
export type BookPayload = Pick<
  AddRequest,
  | "title"
  | "subtitle"
  | "authors"
  | "description"
  | "pageCount"
  | "duration"
  | "publishedYear"
  | "language"
  | "genreId"
  | "isbns"
  | "coverUrl"
  | "sources"
>;

type Contents = NonNullable<
  InferResponseType<Api["uploads"][":id"]["$get"], 200>["contents"]
>;

/** An e-book file uploaded to add a book with, under its upload's id. */
export type Staged = Extract<Contents, { kind: "ebook" }> & { id: string };

/** The answers to "Same book?" and to replacing the book's file. */
type Answer = { attachTo?: string; keepSeparate?: true; replace?: true };

type Save = { payload: BookPayload; answer?: Answer };

/**
 * The server asks first: the book is in the library, the same book exists,
 * or it has a file of this format already.
 */
type Question = {
  code: "isbn_taken" | "same_book" | "format_exists";
  bookId: string;
  save: Save;
};

const isQuestion = (error: Error | null) =>
  error instanceof ApiError &&
  (error.code === "isbn_taken" ||
    error.code === "same_book" ||
    error.code === "format_exists");

export const fromCandidate = (candidate: Candidate): BookPayload => ({
  title: candidate.title,
  subtitle: candidate.subtitle,
  authors: candidate.authors,
  description: candidate.description,
  pageCount: candidate.pageCount,
  publishedYear: candidate.publishedYear,
  language: candidate.language,
  genreId: candidate.genreId,
  isbns: candidate.isbn13 ? [candidate.isbn13] : [],
  coverUrl: candidate.coverUrl ?? undefined,
  sources: candidate.sources,
});

/** Messages for the errors adding or editing a book can run into. */
export function useBookErrorMessage() {
  const { t } = useTranslation("books");
  const errorMessage = useErrorMessage();
  return (error: Error) => {
    if (error instanceof ApiError) {
      if (error.code === "validation_failed" && error.message.includes("isbns"))
        return t("form.isbnInvalid");
      if (error.code === "invalid_image") return t("form.imageInvalid");
      if (error.code === "file_too_large") return t("upload.tooLarge");
      if (error.code === "isbn_taken") return t("edit.isbnTaken");
    }
    return errorMessage(error);
  };
}

export const lookupIsbn = (isbn: string) =>
  callServer((api) => api.metadata.isbn[":isbn"].$get({ param: { isbn } }));

export const searchCatalogues = async (q: string) =>
  (await callServer((api) => api.metadata.search.$get({ query: { q } }))).items;

const lastLocationKey = "books.lastLocation";

/** The place of the last book added, or kept for later, which the next one starts with. */
const rememberedLocation = () => Storage.getItemSync(lastLocationKey) || null;

export const rememberLocation = (locationId: string | null) =>
  Storage.setItemSync(lastLocationKey, locationId ?? "");

export type AddBookFlow = ReturnType<typeof useAddBook>;

/**
 * The ownership (with the remembered place), saving, and the questions the
 * server asks before a book is added. Each added book refreshes the phone's
 * copy, so that it shows in the Library.
 */
export function useAddBook({
  initial,
  ebook,
  onAdded,
}: {
  /** Where the book goes to begin with; the remembered place otherwise. */
  initial?: Ownership;
  /** An e-book file the book is added with, instead of an ownership. */
  ebook?: Staged;
  /** `known` when the book was in the system already. */
  onAdded: (message: string, known: boolean) => void;
}) {
  const { t } = useTranslation("books");
  const locations = useLocalData(listLocations);
  const [ownership, setOwnership] = useState<Ownership>(
    () =>
      initial ?? {
        kind: "library",
        locationId: rememberedLocation(),
        format: null,
        person: null,
      },
  );
  const [personMissing, setPersonMissing] = useState(false);
  const [question, setQuestion] = useState<Question>();
  const personName = useChosenName(ownership.person);
  // A remembered place may have been deleted since.
  const current = {
    ...ownership,
    locationId: locations.some((l) => l.id === ownership.locationId)
      ? ownership.locationId
      : null,
  };

  /** Whether a borrowed book has its person; says so where it has not. */
  const ready = () => {
    if (!ebook && current.kind === "borrowed" && !personName) {
      setPersonMissing(true);
      return false;
    }
    return true;
  };

  const finish = (message: string, known: boolean) => {
    rememberLocation(current.locationId);
    refresh();
    setQuestion(undefined);
    onAdded(message, known);
  };

  const save = useMutation({
    mutationFn: ({ payload, answer }: Save) =>
      callServer((api) =>
        api.books.$post({
          json: {
            ...payload,
            ...(ebook ? { upload: ebook.id } : ownershipJson(current)),
            ...answer,
          },
        }),
      ),
    onSuccess: (book) => {
      const known = book.outcome === "known" || book.statusKept;
      const message = book.statusKept
        ? t("add.statusKept", { title: book.title })
        : book.outcome === "known"
          ? t(`add.known.${ebook ? "ebook" : current.kind}`, {
              title: book.title,
            })
          : t("add.added", { title: book.title });
      finish(message, known);
    },
    onError: (error, variables) => {
      if (error instanceof ApiError && isQuestion(error)) {
        setQuestion({
          code: error.code as Question["code"],
          bookId: String(error.details.bookId),
          save: variables,
        });
        // The questions show the book from the phone's copy, which may not
        // have it yet when it was added elsewhere.
        refresh();
      }
    },
  });

  return {
    ownership: current,
    setOwnership: (value: Ownership) => {
      setOwnership(value);
      setPersonMissing(false);
    },
    personMissing,
    /** Starts the new copy's format from what a lookup found. */
    prefillFormat: (candidate: Candidate | null) =>
      setOwnership((value) => ({
        ...value,
        format: candidate?.format ?? null,
      })),
    ready,
    submit: (payload: BookPayload) => {
      if (ready()) save.mutate({ payload });
    },
    question,
    answer: (answer: Answer) => {
      if (question) {
        save.mutate({
          ...question.save,
          answer: { ...question.save.answer, ...answer },
        });
      }
    },
    addedCopy: (title: string) => finish(t("add.added", { title }), false),
    skip: () => setQuestion(undefined),
    isPending: save.isPending,
    /** A failure that is not one of the questions. */
    error: save.error && !isQuestion(save.error) ? save.error : null,
    reset: () => save.reset(),
  };
}
