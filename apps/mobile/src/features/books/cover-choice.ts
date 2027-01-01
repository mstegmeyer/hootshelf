import { Directory, File, Paths } from "expo-file-system";
import { router } from "expo-router";
import { useState } from "react";
import { thumbnailName, withoutTone } from "../../data/thumbnail-name.ts";
import { callServer, sendFile, Unreachable } from "../server/call.ts";
import { getSession, onSessionReset } from "../session/session.ts";
import { refresh } from "../sync/refresh.ts";
import type { Candidate } from "./add-book-flow.ts";
import { keepThumbnail } from "./thumbnails.ts";

/** A cover chosen for a book not added yet: a catalogue's, or an own image. */
export type PickedCover =
  { url: string; previewUrl: string } | { file: string };

export type CoverRequest = {
  candidate: Candidate;
  /** The cover the book gets without a choice. */
  suggested: { previewUrl: string | null; url: string | null };
  picked: PickedCover | undefined;
  onPick: (picked: PickedCover | undefined) => void;
};

// A route's params cannot carry the callback, so the sheet takes it from here.
let request: CoverRequest | undefined;

export const coverRequest = () => request;

/**
 * The cover chosen in the picker for a book not added yet, remembered for
 * that lookup's result only.
 */
export function useCoverChoice() {
  const [choice, setChoice] = useState<{
    candidate: Candidate;
    picked: PickedCover | undefined;
  }>();
  const pickedFor = (candidate: Candidate) =>
    choice?.candidate === candidate ? choice.picked : undefined;
  /** `fileCoverUrl` is the attached EPUB's own cover, no catalogue's. */
  const choose = (candidate: Candidate, fileCoverUrl?: string | null) => {
    request = {
      candidate,
      suggested: fileCoverUrl
        ? { previewUrl: fileCoverUrl, url: null }
        : { previewUrl: candidate.coverPreviewUrl, url: candidate.coverUrl },
      picked: pickedFor(candidate),
      onPick: (picked) => setChoice({ candidate, picked }),
    };
    router.navigate("/choose-cover");
  };
  return { pickedFor, choose };
}

/** What the server answers about a book whose cover changed. */
export type CoveredBook = {
  coverUrl: string | null;
  thumbnailUrl: string | null;
};

/** Uploads an image of the phone as the book's cover. */
export const sendCover = (bookId: string, uri: string) =>
  sendFile<CoveredBook>(
    (api) => api.books[":id"].cover.$url({ param: { id: bookId } }),
    new File(uri),
    "PUT",
  );

/** Gives the book the picture kept before the first try, or none again. */
export const restoreCover = (
  bookId: string,
  kept: string | null,
): Promise<CoveredBook> =>
  kept
    ? sendCover(bookId, kept)
    : callServer((api) =>
        api.books[":id"].cover.$delete({ param: { id: bookId } }),
      );

/** The key of the place that holds the cover the book had at the start. */
const firstKey = "current";

/**
 * Covers tried on a book. Requests go one after the other, and of the presses
 * made while one runs only the last is sent.
 */
export function createCoverTrial<Option extends { key: string }>({
  put,
  restore,
  onChange,
  onError,
  onIdle,
}: {
  put: (option: Option) => Promise<unknown>;
  restore: () => Promise<unknown>;
  onChange: () => void;
  onError: (error: Error, option: Option) => void;
  onIdle?: () => void;
}) {
  /** The cover the book has, as far as this trial knows. */
  let current: string | undefined = firstKey;
  let pressed: Option | undefined;
  let touched = false;
  // A request without an answer may still have reached the server.
  let unsure = false;
  let sending = false;

  const run = async () => {
    sending = true;
    while (pressed && (unsure || pressed.key !== current)) {
      const next = pressed;
      try {
        await (next.key === firstKey ? restore() : put(next));
        current = next.key;
        unsure = false;
      } catch (error) {
        unsure ||= error instanceof Unreachable;
        if (pressed === next) pressed = undefined;
        onError(error as Error, next);
      }
      onChange();
    }
    sending = false;
    onIdle?.();
  };

  return {
    press(option: Option) {
      pressed = option;
      touched = true;
      onChange();
      if (!sending) void run();
    },
    /** The book's cover changed elsewhere: what is pressed next is sent. */
    forget() {
      current = undefined;
      pressed = undefined;
      onChange();
    },
    get touched() {
      return touched;
    },
    get isSending() {
      return sending;
    },
    get current() {
      return current;
    },
    get pressed() {
      return pressed?.key ?? current;
    },
  };
}

const address = (coverUrl: string | null) => coverUrl && withoutTone(coverUrl);

const keptFolder = () => new Directory(Paths.cache, "kept-covers");

/**
 * The cover at `coverUrl` as a file in the cache folder, from where it can be
 * put back, or null without one. Its name carries the cover's version, so a
 * file that is there is never fetched again: the server answers an old address
 * with the present cover.
 */
function keeper(coverUrl: string | null) {
  let kept: Promise<string | null> | undefined;
  const load = async () => {
    if (!coverUrl) return null;
    const folder = keptFolder();
    folder.create({ idempotent: true, intermediates: true });
    const file = new File(folder, `${thumbnailName(coverUrl)}.jpg`);
    if (file.exists && file.size > 0) return file.uri;
    const { server, token } = getSession();
    const response = await fetch(`${server}${withoutTone(coverUrl)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    // A cover whose file the server lost: the book can still get a new one.
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Cover answered ${response.status}`);
    file.create({ overwrite: true });
    await file.write(new Uint8Array(await response.arrayBuffer()));
    return file.uri;
  };
  return () => {
    kept ??= load().catch((error: unknown) => {
      kept = undefined;
      throw error;
    });
    return kept;
  };
}

/** A cover to put on a book; the `key` of a found one is its address. */
type Tried = { key: string; kind: "current" | "own" | "found" };

function putOnBook(bookId: string, { key, kind }: Tried) {
  if (kind === "own") return sendCover(bookId, key);
  return callServer((api) =>
    api.books[":id"].cover.choose.$post({
      param: { id: bookId },
      json: { url: key },
    }),
  );
}

function makeBookTrial(bookId: string, opened: CoveredBook) {
  const keep = keeper(opened.coverUrl);
  // The addresses this trial knows the book's cover by.
  const known = new Set([address(opened.coverUrl)]);
  let shown = address(opened.coverUrl);
  let watcher:
    | { onChange: () => void; onError: (error: Error, option: Tried) => void }
    | undefined;

  const settle = async (change: Promise<CoveredBook>) => {
    const answer = await change;
    known.add(address(answer.coverUrl));
    const { server, token } = getSession();
    // With its thumbnail on the phone, the cover and its colour change
    // together.
    if (answer.thumbnailUrl && server && token) {
      await keepThumbnail(server, token, answer.thumbnailUrl);
    }
    await refresh();
  };
  // A cover that another device gave the book: what is pressed next is sent.
  const lookAgain = () => {
    if (cover.isSending || known.has(shown)) return;
    known.add(shown);
    cover.forget();
  };
  const cover = createCoverTrial<Tried>({
    // Nothing is tried before the old cover is safe.
    put: async (option) => {
      await keep();
      await settle(putOnBook(bookId, option));
    },
    restore: async () => settle(restoreCover(bookId, await keep())),
    onChange: () => watcher?.onChange(),
    onError: (error, option) => watcher?.onError(error, option),
    onIdle: lookAgain,
  });

  return {
    opened,
    keep,
    cover,
    /** The picture of the phone that was tried last. */
    own: null as string | null,
    watch(next: NonNullable<typeof watcher>) {
      watcher = next;
    },
    /** The address the phone's copy names for the book's cover. */
    shows(coverUrl: string | null) {
      shown = address(coverUrl);
      lookAgain();
    },
  };
}

const trials = new Map<string, ReturnType<typeof makeBookTrial>>();

/**
 * The trial of a book's covers, the same across openings of the sheet while it
 * sends or the phone's copy still names the cover it started from: its presses
 * stay in order, and its first cover stays the first.
 */
export function bookTrial(bookId: string, now: CoveredBook) {
  const held = trials.get(bookId);
  if (
    held &&
    (held.cover.isSending ||
      address(held.opened.coverUrl) === address(now.coverUrl))
  ) {
    return held;
  }
  const made = makeBookTrial(bookId, {
    coverUrl: now.coverUrl,
    thumbnailUrl: now.thumbnailUrl,
  });
  trials.set(bookId, made);
  return made;
}

onSessionReset(() => {
  for (const { cover } of trials.values()) cover.forget();
  trials.clear();
  const folder = keptFolder();
  if (folder.exists) folder.delete();
});
