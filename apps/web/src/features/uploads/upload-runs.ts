import i18next from "i18next";
import { useSyncExternalStore } from "react";
import { ApiError, api, unwrap } from "../../lib/api";
import { attachUpload } from "../books/queries";
import { type Staged, stage } from "./queries";
import {
  audiobookFingerprint,
  audioFilesOf,
  cancelRememberedUpload,
  ebookFingerprint,
  forgetUpload,
  type Progress,
  uploadAudiobook,
  uploadEbook,
} from "./upload";

export type UploadKind = "ebook" | "audiobook";

type BookChoice = {
  id: string;
  title: string;
  /**
   * The file the person agreed to replace. The yes is about this one alone:
   * where the book has another by now, it is asked again.
   */
  replaces?: string;
  /** Given on the adding card: its arrival offers to take the file away. */
  undo?: boolean;
};

export type UploadInput = {
  kind: UploadKind;
  files: File[];
  book?: BookChoice;
  /** Sent before the book is given the file. */
  before?: () => Promise<unknown>;
};

export type UploadRun = {
  id: string;
  kind: UploadKind;
  /** "Heretics.epub", "Dune (18 files)". */
  name: string;
  /** Null: its book is not chosen yet. */
  bookId: string | null;
  bookTitle: string | null;
  replace: boolean;
  undoable: boolean;
  /** From 0 to 1, or null while it waits for its turn. */
  share: number | null;
  /** Which of several files is under way. */
  file: { number: number; count: number } | null;
  continued: boolean;
  /** Everything is sent and the book is getting it: too late to cancel. */
  attaching: boolean;
  /** `ready`: sent, waits for its book. */
  state: "running" | "ready" | "done" | "failed";
  staged: Staged | null;
  /** What the book got. */
  fileId: string | null;
  error: Error | null;
};

type Entry = {
  run: UploadRun;
  input: UploadInput;
  /** Names and sizes, under which the upload is remembered. */
  print: string;
  /** Of the work under way; null while it waits or has ended. */
  abort: AbortController | null;
};

const atOnce = 2;
/** Refusals of the files themselves, which sending them again cannot cure. */
const refusedFiles = new Set([
  "duplicate_file",
  "unsupported_file",
  "unreadable_file",
  "file_too_large",
]);
export const isRefusedFile = (error: Error | null) =>
  error instanceof ApiError && refusedFiles.has(error.code);

const isPdf = (file: File) =>
  file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf";

/** The book's file of the kind that is on its way. */
function fileOf<Stored extends { format: string }>(
  stored: Stored[],
  { kind, files }: Pick<UploadInput, "kind" | "files">,
) {
  const format = kind === "ebook" && (isPdf(files[0] as File) ? "pdf" : "epub");
  return stored.find((file) =>
    format
      ? file.format === format
      : file.format !== "epub" && file.format !== "pdf",
  );
}

/** Whether the file the person agreed to replace is still the book's. */
async function mayReplace({ kind, files, book }: UploadInput) {
  if (!book?.replaces) return false;
  const detail = await unwrap(
    api.books[":id"].$get({ param: { id: book.id } }),
  );
  return fileOf(detail.files, { kind, files })?.id === book.replaces;
}

/** Above the pages, so that an upload goes on while other pages are open. */
const entries = new Map<string, Entry>();
let runs: readonly UploadRun[] = [];
const listeners = new Set<() => void>();

function tell() {
  runs = [...entries.values()].map((entry) => entry.run);
  for (const listener of listeners) listener();
}

function change(entry: Entry, next: Partial<UploadRun>) {
  entry.run = { ...entry.run, ...next };
  tell();
}

export const subscribeUploads = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const getUploadRuns = () => runs;
export const useUploadRuns = () =>
  useSyncExternalStore(subscribeUploads, getUploadRuns);

function nameOf({ files, book, kind }: UploadInput) {
  const first = files[0] as File;
  if (kind === "ebook") return first.name;
  const tracks = audioFilesOf(files);
  if (tracks.length < 2) return tracks[0]?.name ?? first.name;
  const folder = first.webkitRelativePath?.split("/")[0];
  const count = i18next.t("audiobooks:file.tracks", { count: tracks.length });
  return `${folder || book?.title || tracks[0]?.name} (${count})`;
}

export function startUpload(input: UploadInput): string {
  const print =
    input.kind === "ebook"
      ? ebookFingerprint(input.files[0] as File)
      : audiobookFingerprint(input.files);
  const bookId = input.book?.id ?? null;
  for (const [id, entry] of entries) {
    if (entry.print !== print || entry.run.bookId !== bookId) continue;
    const { state } = entry.run;
    if (state === "running" || state === "ready") return id;
    // What is chosen again takes the place of what failed.
    if (entry.run.state === "failed") entries.delete(id);
  }
  const id = crypto.randomUUID();
  entries.set(id, {
    input,
    print,
    abort: null,
    run: {
      id,
      kind: input.kind,
      name: nameOf(input),
      bookId,
      bookTitle: input.book?.title ?? null,
      replace: Boolean(input.book?.replaces),
      undoable: false,
      share: null,
      file: null,
      continued: false,
      attaching: false,
      state: "running",
      staged: null,
      fileId: null,
      error: null,
    },
  });
  tell();
  pump();
  return id;
}

/** Starts those whose turn it is. */
function pump() {
  const busy = [...entries.values()].filter((entry) => entry.abort);
  // The same files twice at once would disturb each other's pieces.
  const taken = new Set(busy.map((entry) => entry.print));
  let free = atOnce - busy.length;
  for (const entry of entries.values()) {
    if (free <= 0) return;
    if (entry.abort || entry.run.state !== "running") continue;
    if (taken.has(entry.print)) continue;
    taken.add(entry.print);
    free -= 1;
    void execute(entry);
  }
}

async function execute(entry: Entry) {
  const abort = new AbortController();
  entry.abort = abort;
  // Cancelled, or its person has signed out: nothing more may happen then.
  const isOver = () =>
    abort.signal.aborted || entries.get(entry.run.id) !== entry;
  const onProgress = (progress: Progress) => {
    if (isOver()) return;
    change(entry, {
      share: progress.total > 0 ? progress.sent / progress.total : 0,
      file: { number: progress.file, count: progress.count },
      continued: progress.resumed,
    });
  };
  try {
    const { kind, files, before } = entry.input;
    const options = { signal: abort.signal, onProgress };
    const upload =
      entry.run.staged?.id ??
      (kind === "ebook"
        ? await uploadEbook(files[0] as File, options)
        : await uploadAudiobook(files, options));
    if (isOver()) return;
    const { bookId } = entry.run;
    if (bookId === null) {
      const staged = await stage(upload);
      if (isOver()) return;
      if (staged.kind !== kind) {
        throw new ApiError(400, "unsupported_file", "Of another kind");
      }
      change(entry, { state: "ready", share: 1, staged });
    } else {
      change(entry, { attaching: true, share: 1 });
      await before?.();
      const replace = await mayReplace(entry.input);
      if (isOver()) return;
      change(entry, { replace });
      const attached = await attachUpload(bookId, upload, replace);
      forgetUpload(upload);
      if (isOver()) return;
      const fileId = fileOf(attached.files, entry.input)?.id ?? null;
      change(entry, { state: "done", attaching: false, fileId });
    }
  } catch (error) {
    if (isOver()) return;
    if (isRefusedFile(error as Error)) {
      void cancelRememberedUpload(entry.print);
    }
    change(entry, {
      state: "failed",
      attaching: false,
      error: error as Error,
    });
  } finally {
    // One that was taken up again in the meantime has its own.
    if (entry.abort === abort) entry.abort = null;
    pump();
  }
}

/** Goes on where it stopped. */
export function retryUpload(id: string) {
  const entry = entries.get(id);
  if (entry?.run.state !== "failed") return;
  change(entry, { state: "running", share: null, error: null });
  pump();
}

/** Of a run that waits for its book, or whose question has been answered. */
export function giveUploadTo(id: string, book: BookChoice) {
  const entry = entries.get(id);
  if (!entry || entry.run.state === "done" || entry.abort) return;
  entry.input = { ...entry.input, book };
  change(entry, {
    state: "running",
    bookId: book.id,
    bookTitle: book.title,
    replace: Boolean(book.replaces),
    undoable: !book.replaces && (book.undo ?? entry.run.undoable),
    error: null,
  });
  pump();
}

/** Returns what was started, to start it again; nothing when it is too late. */
export function cancelUpload(id: string): UploadInput | undefined {
  const entry = entries.get(id);
  if (!entry || entry.run.attaching || entry.run.state === "done") return;
  entries.delete(id);
  entry.abort?.abort();
  const isShared = [...entries.values()].some(
    (other) => other.abort && other.print === entry.print,
  );
  if (!isShared) void cancelRememberedUpload(entry.print);
  tell();
  pump();
  return entry.input;
}

/** Forgets a run that has ended and been dealt with. */
export function dismissUpload(id: string) {
  if (entries.get(id)?.run.state !== "done") return;
  entries.delete(id);
  tell();
}

/**
 * What follows an arrival, and then the run goes: its row must not stay, even
 * where the following fails.
 */
export async function settleUpload(
  id: string,
  follow: () => Promise<unknown>,
  refresh: () => Promise<unknown>,
) {
  await follow().catch(() => undefined);
  try {
    await refresh();
  } finally {
    dismissUpload(id);
  }
}

/** Ends the uploads of the person who signs out. */
export function dropUploads() {
  const all = [...entries.values()];
  entries.clear();
  for (const entry of all) entry.abort?.abort();
  tell();
}
