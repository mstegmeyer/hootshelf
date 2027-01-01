import { planAddToMatch, toIsoDate } from "@hootshelf/core";
import { useMutation } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import Storage from "expo-sqlite/kv-store";
import type { InferRequestType, InferResponseType } from "hono/client";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { listLocations } from "../../data/locations.ts";
import { lastingContact } from "../../data/queue.ts";
import { localDb } from "../../local-db.ts";
import { useLocalData } from "../../use-local-data.ts";
import type { Added } from "../add/take-back.ts";
import { useChosenName } from "../contacts/person-picker.tsx";
import { offerLoanReminders } from "../loans/reminders.ts";
import { rememberPlace } from "../pick/latest-places.ts";
import {
  type Api,
  ApiError,
  callServer,
  useErrorMessage,
} from "../server/call.ts";
import { showSnackbar } from "../shell/snackbar.tsx";
import { refresh } from "../sync/refresh.ts";
import { type PickedCover, sendCover } from "./cover-choice.ts";
import { type Ownership, ownershipJson } from "./ownership.tsx";

// Adding a book, shared by the scanner, the Add sheet and the To add list,
// as the web's add-book-flow.

/** A book found in the catalogues. */
export type Candidate = InferResponseType<
  Api["metadata"]["isbn"][":isbn"]["$get"],
  200
>;

/** A book of the library that a lookup or upload may belong to. */
export type BookMatch = Candidate["matches"][number];

type AddRequest = InferRequestType<Api["books"]["$post"]>["json"];

/** The book as it is sent; `coverUrl` and `sources` come from a lookup. */
export type BookPayload = Pick<
  AddRequest,
  | "title"
  | "subtitle"
  | "authors"
  | "narrators"
  | "description"
  | "pageCount"
  | "duration"
  | "publishedYear"
  | "language"
  | "genreId"
  | "isbns"
  | "seriesName"
  | "seriesPosition"
  | "coverUrl"
  | "sources"
>;

type Contents = NonNullable<
  InferResponseType<Api["uploads"][":id"]["$get"], 200>["contents"]
>;

/** An e-book file uploaded to add a book with, under its upload's id. */
export type Staged = Extract<Contents, { kind: "ebook" }> & { id: string };

/** What the new book is given beyond where it goes. */
export type Extras = {
  note?: string;
  /** Starts reading it on this day. */
  startedOn?: string;
};

export type Save = Extras &
  (
    | { kind: "create"; payload: BookPayload; cover?: PickedCover }
    | { kind: "match"; match: BookMatch; isbn13: string | null }
  );

/** What an add made, and the words for it. */
export type AddedBook = Added & {
  message: string;
  /** "I am reading it" was asked for and could not be set. */
  statusNotSet?: boolean;
};

type Outcome = Omit<Added, "newBook" | "copyIds" | "files"> &
  Partial<Pick<Added, "newBook" | "copyIds" | "files">> & {
    statusKept?: boolean;
    statusNotSet?: boolean;
  };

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
  const { t } = useTranslation(["books", "uploads"]);
  const errorMessage = useErrorMessage();
  return (error: Error) => {
    if (error instanceof ApiError) {
      if (error.code === "validation_failed" && error.message.includes("isbns"))
        return t("form.isbnInvalid");
      if (error.code === "invalid_image") return t("form.imageInvalid");
      if (error.code === "file_too_large") return t("uploads:ebook.tooLarge");
      if (error.code === "isbn_taken") return t("edit.isbnTaken");
    }
    return errorMessage(error);
  };
}

export const lookupIsbn = (isbn: string) =>
  callServer((api) => api.metadata.isbn[":isbn"].$get({ param: { isbn } }));

export const searchCatalogues = async (q: string) =>
  (await callServer((api) => api.metadata.search.$get({ query: { q } }))).items;

export const resolveBookUrl = (url: string) =>
  callServer((api) => api.metadata.url.$get({ query: { url } }));

const lastLocationKey = "books.lastLocation";

/** The place of the last book added, or kept for later, which the next one starts with. */
export const rememberedLocation = () =>
  Storage.getItemSync(lastLocationKey) || null;

export function rememberLocation(locationId: string | null) {
  Storage.setItemSync(lastLocationKey, locationId ?? "");
  rememberPlace(locationId);
}

export type AddBookFlow = ReturnType<typeof useAddBook>;

/**
 * The ownership (with the remembered place) and saving: either creating a new
 * book (`POST /books`) or adding to a matched book through that book's own
 * routes. Each added book refreshes the phone's copy, so that it shows in the
 * Library.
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
  onAdded: (added: AddedBook) => void;
}) {
  const { t } = useTranslation("books");
  const bookErrorMessage = useBookErrorMessage();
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

  const finish = (added: AddedBook) => {
    rememberLocation(current.locationId);
    refresh();
    onAdded(added);
  };

  const save = useMutation({
    mutationFn: async (request: Save): Promise<Outcome> => {
      // A person the server may not know by id yet goes by name.
      const owned = current.person
        ? { ...current, person: lastingContact(localDb, current.person) }
        : current;
      const { note, startedOn } = request;
      if (request.kind === "create") {
        const { cover } = request;
        const goes = ebook ? { upload: ebook.id } : ownershipJson(owned);
        const book = await callServer((api) =>
          api.books.$post({
            json: {
              ...request.payload,
              ...(cover && {
                coverUrl: "url" in cover ? cover.url : undefined,
              }),
              ...goes,
              ...("copy" in goes && note && { copy: { ...goes.copy, note } }),
              ...(startedOn && { startedOn }),
            },
          }),
        );
        if (cover && "file" in cover) {
          // The book is added by now: failing would have it added twice.
          await sendCover(book.id, cover.file).catch((error) =>
            showSnackbar({
              message: t("add.coverFailed", {
                title: book.title,
                reason: bookErrorMessage(error),
              }),
              tone: "error",
            }),
          );
        }
        const wanted = "wantToRead" in goes;
        return {
          bookId: book.id,
          title: book.title,
          newBook: true,
          copyIds: book.copies.map(({ id }) => id),
          files: book.files.map(({ id, createdAt }) => ({ id, createdAt })),
          borrowed: "borrowedFrom" in goes,
          ...((wanted || startedOn) && {
            reading: { status: wanted ? "want" : "reading" },
          }),
        };
      }

      const { match } = request;
      const { id: bookId, title } = match.book;
      const plan = planAddToMatch(match, {
        file: ebook ? { id: ebook.id, format: ebook.format } : undefined,
        ownership: owned,
        isbn13: request.isbn13,
        today: toIsoDate(new Date()),
      });
      if (plan.patchIsbns) {
        await callServer((api) =>
          api.books[":id"].$patch({
            param: { id: bookId },
            json: { isbns: plan.patchIsbns ?? undefined },
          }),
        );
      }
      const added: Outcome = { bookId, title };
      const { action } = plan;
      // The answer holds every copy and file; ours are those new since now.
      const have = () =>
        callServer((api) => api.books[":id"].$get({ param: { id: bookId } }));
      if (action.kind === "file") {
        const before = await have();
        const updated = await callServer((api) =>
          api.books[":id"].files.$post({
            param: { id: bookId },
            json: { upload: action.upload, replace: action.replace },
          }),
        );
        // A replaced file keeps its id: the one before it cannot come back.
        added.files = updated.files
          .filter(({ id }) => !before.files.some((file) => file.id === id))
          .map(({ id, createdAt }) => ({ id, createdAt }));
      }
      if (action.kind === "copy") {
        const before = await have();
        const updated = await callServer((api) =>
          api.books[":id"].copies.$post({
            param: { id: bookId },
            json: {
              locationId: action.locationId,
              format: action.format,
              ...(note && { note }),
            },
          }),
        );
        const made = updated.copies.filter(
          ({ id }) => !before.copies.some((copy) => copy.id === id),
        );
        // With a second new one there is no telling which is ours.
        if (made.length === 1) added.copyIds = made.map(({ id }) => id);
      }
      if (action.kind === "borrowed") {
        const made = await callServer((api) =>
          api.loans.borrowed.$post({
            json: {
              bookId,
              contact: action.contact,
              startedOn: action.startedOn,
              dueOn: action.dueOn,
            },
          }),
        );
        added.loanId = made.id;
      }
      /** False where the book has another status by now. */
      const setStatus = async (
        status: "want" | "reading",
        date: string,
        id: string,
      ) => {
        try {
          await callServer((api) =>
            api.reading.books[":bookId"].$put({
              param: { bookId },
              json: { id, status, date, ifCurrent: match.reading },
            }),
          );
          return true;
        } catch (error) {
          if (error instanceof ApiError && error.code === "reading_changed") {
            return false;
          }
          throw error;
        }
      };
      if (action.kind === "want") {
        const id = randomUUID();
        if (await setStatus("want", action.date, id)) {
          added.reading = { id, status: "want" };
        } else added.statusKept = true;
      }
      if (action.kind === "status-kept") added.statusKept = true;
      if (startedOn) {
        const id = randomUUID();
        // The book is added by now: failing would have it added twice.
        const isSet = await setStatus("reading", startedOn, id).catch(
          () => false,
        );
        if (!isSet) added.statusNotSet = true;
        // Over an earlier status there is nothing that Undo could bring back.
        else if (!match.reading) added.reading = { id, status: "reading" };
      }
      return added;
    },
    onSuccess: ({ statusKept, ...made }) => {
      finish({
        newBook: false,
        copyIds: [],
        files: [],
        ...made,
        message: statusKept
          ? t("add.statusKept", { title: made.title })
          : t("add.added", { title: made.title }),
      });
      if (!ebook && current.kind === "borrowed") {
        void offerLoanReminders(current.dueOn ?? null);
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
    /** As `create` and `addToMatch`, for a button that says how it went. */
    send: (request: Save) => save.mutateAsync(request),
    create: (payload: BookPayload, cover?: PickedCover) => {
      if (ready()) save.mutate({ kind: "create", payload, cover });
    },
    addToMatch: (match: BookMatch, isbn13: string | null) => {
      if (ready()) save.mutate({ kind: "match", match, isbn13 });
    },
    isPending: save.isPending,
    error: save.error,
    reset: () => save.reset(),
  };
}
