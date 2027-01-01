// The types of a queued change, shared by queue.ts (which makes changes) and
// apply.ts (which applies them to the local copy).

import type { Beside, ReadFormat, UndoFinish } from "@hootshelf/core";
import type { InferRequestType } from "hono/client";
import type { createApi } from "./api.ts";
import type { ChangeKind, queuedChange, reading } from "./schema.ts";

export type Api = ReturnType<typeof createApi>;
export type ReadingBook = Api["reading"]["books"][":bookId"];
export type ApiBodies = {
  status: InferRequestType<ReadingBook["$put"]>["json"];
  progress: InferRequestType<ReadingBook["progress"]["$post"]>["json"];
  finish: InferRequestType<ReadingBook["finish"]["$post"]>["json"];
  reopen: InferRequestType<ReadingBook["reopen"]["$post"]>["json"];
  review: InferRequestType<ReadingBook["review"]["$put"]>["json"];
  lend: InferRequestType<Api["loans"]["lent"]["$post"]>["json"];
  return: InferRequestType<Api["loans"][":id"]["return"]["$post"]>["json"];
  editLoan: InferRequestType<Api["loans"][":id"]["$patch"]>["json"];
  pageCount: InferRequestType<Api["books"][":id"]["$patch"]>["json"];
  remove: InferRequestType<Api["books"]["remove"]["$post"]>["json"];
  goal: InferRequestType<Api["statistics"]["goals"][":year"]["$put"]>["json"];
  markPut: InferRequestType<Api["marks"][":id"]["$put"]>["json"];
  moveCopy: InferRequestType<
    Api["books"][":id"]["copies"][":copyId"]["$patch"]
  >["json"];
  wantPlace: InferRequestType<ReadingBook["want-place"]["$put"]>["json"];
};
export type ApiParams = {
  removeProgress: InferRequestType<
    ReadingBook["progress"][":id"]["$delete"]
  >["param"];
};

export type ReadingStatus = (typeof reading.$inferSelect)["status"];
export type ActiveStatus = Exclude<ReadingStatus, "read">;
export type Seen = { id: string; status: ReadingStatus } | null;
/** The statuses undoing a finish gives back. */
export type Reopened = Extract<UndoFinish, { kind: "reopen" }>["status"];
export type ContactInput = { id: string } | { name: string };
/** The format and the review of a read-through before a finish, if it had them. */
export type Kept = {
  keptFormat?: ReadFormat;
  keptReview?: { rating: number | null; note: string | null };
};

// What each change asks of the server: the request's body, and the book or
// loan its path names. The API makes everything a replay needs optional; the
// queue always sends it. Intersecting with the API's types still checks every
// body against them.
//
// A new kind also needs (not checked by the compiler): every synced table its
// apply function writes to listed in `tables`, any `dependsOn` link from other
// kinds' enqueuers, and its server error codes in `reason`
// (`apps/mobile/src/features/sync/not-sent-screen.tsx`).
export type Intents = {
  status: {
    bookId: string;
    status: ActiveStatus;
    date: string;
    id: string;
    ifCurrent: Seen;
  } & ApiBodies["status"];
  progress: {
    bookId: string;
    date: string;
    page?: number;
    time?: number;
    pageCount?: number;
    duration?: number;
    id: string;
    readingId: string;
    automatic?: true;
  } & ApiBodies["progress"];
  finish: {
    bookId: string;
    date: string | null;
    pageCount?: number;
    id: string;
    ifCurrent: Seen;
  } & ApiBodies["finish"];
  reopen: {
    bookId: string;
    status: Reopened;
    ifCurrent: { id: string; status: "read" };
  } & ApiBodies["reopen"];
  /** A field left out stays as it is, as on the server. */
  review: {
    bookId: string;
    rating?: number | null;
    note?: string | null;
    format?: ReadFormat | null;
    readingId: string;
  } & ApiBodies["review"];
  lend: {
    copyId: string;
    contact: ContactInput;
    startedOn: string;
    /** Missing in lends queued before due days. */
    dueOn?: string | null;
    note: string | null;
    id: string;
  } & ApiBodies["lend"];
  return: { loanId: string; endedOn: string } & ApiBodies["return"];
  /**
   * The fields the edit changed; one left out stays as it is, as on the
   * server. `endedOn` only for a returned loan: a day corrects it, null
   * reopens the loan.
   */
  editLoan: {
    loanId: string;
    contact?: ContactInput;
    startedOn?: string;
    endedOn?: string | null;
    dueOn?: string | null;
    note?: string | null;
  } & ApiBodies["editLoan"];
  pageCount: { bookId: string; pageCount: number } & ApiBodies["pageCount"];
  /** `only`: what the person was asked about; removals queued before it was kept lack it and take everything. */
  remove: { bookIds: string[] } & ApiBodies["remove"];
  /** Setting both `books` and `pages` to null removes the goal for `year`. */
  goal: {
    year: number;
    books: number | null;
    pages: number | null;
    id: string;
  } & ApiBodies["goal"];
  /** `id` names the progress entry. */
  removeProgress: { bookId: string; id: string } & ApiParams["removeProgress"];
  markPut: { id: string } & ApiBodies["markPut"];
  markDelete: { id: string };
  moveCopy: {
    bookId: string;
    copyId: string;
    /** Null for no location. */
    locationId: string | null;
  } & ApiBodies["moveCopy"];
  /** The book goes right before or after another one the person wants to read. */
  wantPlace: { bookId: string } & Beside & ApiBodies["wantPlace"];
};

/** A mark as the "Not sent" list names it: a page or a time, a highlight's passage. */
type MarkRefs = About & {
  page: number | null;
  time: number | null;
  note: string | null;
  passage: string | null;
};

export type About = { bookId: string; title: string };
export type Refs = {
  /** `readingId`: the read-through the change creates or changes. */
  status: About & { readingId: string };
  /**
   * `automatic`: the day's entry the reader raises; a refusal drops it.
   * `creates`: an automatic entry that did not exist before it, so that the
   * server has it only once this is sent (missing in entries queued before
   * entries could be removed). `finishes`: the entry is on the last page and
   * marks the book as read. `keptFormat` and `keptReview` as for `finish`.
   */
  progress: About & {
    readingId: string;
    progressId: string;
    automatic?: true;
    creates?: true;
    finishes?: true;
  } & Kept;
  /**
   * `progressId` names the final entry on the phone only: the server makes
   * its own id for it. `keptFormat` and `keptReview`: what the read-through
   * had before, for taking the finish back.
   */
  finish: About & {
    readingId: string;
    progressId: string;
  } & Kept;
  /** `readingId`: the read-through that gets its status from before back. */
  reopen: About & { readingId: string };
  /** `readingId`: the finished or abandoned read-through that is reviewed. */
  review: About & { readingId: string };
  /**
   * `contactId` names a person the server finds or makes by name, on the
   * phone only, until the next pull brings the server's.
   */
  lend: About & { loanId: string; contactName: string; contactId?: string };
  return: About & { loanId: string; contactName: string };
  /** `contactId` as for `lend`, when the edit names a new person. */
  editLoan: About & { loanId: string; contactName: string; contactId?: string };
  pageCount: About;
  /** The first of the books, and how many there are. */
  remove: About & { count: number };
  goal: { year: number };
  /**
   * The entry as it was, for the "Not sent" list. `reopens`: it is the final
   * entry of the finished read-through, which is then being read again.
   */
  removeProgress: About & {
    readingId: string;
    progressId: string;
    date: string;
    page: number | null;
    time: number | null;
    reopens?: true;
  };
  markPut: MarkRefs;
  markDelete: MarkRefs;
  /** `place`: the names down to where it goes, null for no location. */
  moveCopy: About & { copyId: string; place: string[] | null };
  wantPlace: About;
};

export type NewChange = {
  [K in ChangeKind]: {
    kind: K;
    intent: Intents[K];
    tables: (typeof queuedChange.$inferSelect)["tables"];
    refs: Refs[K];
    dependsOn: number | null;
  };
}[ChangeKind];

/** A queued change with its intent and refs typed by its kind. */
export type QueuedChange = Omit<
  typeof queuedChange.$inferSelect,
  "kind" | "intent" | "refs"
> &
  NewChange;

/** Types a row of the queue by its kind. */
export const asChange = (row: typeof queuedChange.$inferSelect) =>
  row as QueuedChange;

export type Change = QueuedChange;

/** The queued change of one kind. */
export type Of<K extends ChangeKind> = Extract<Change, { kind: K }>;
