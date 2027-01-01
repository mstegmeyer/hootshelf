import { File } from "expo-file-system";
import { router } from "expo-router";
import { useState } from "react";
import { callServer, sendFile } from "../server/call.ts";
import type { Candidate } from "./add-book-flow.ts";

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
    router.push("/choose-cover");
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
}: {
  put: (option: Option) => Promise<unknown>;
  restore: () => Promise<unknown>;
  onChange: () => void;
  onError: (error: Error, option: Option) => void;
}) {
  /** The cover the book has, as far as this trial knows. */
  let current: string | undefined = firstKey;
  let pressed: Option | undefined;
  // A request that failed on the way may still have reached the server.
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
        unsure = true;
        if (pressed === next) pressed = undefined;
        onError(error as Error, next);
      }
      onChange();
    }
    sending = false;
  };

  return {
    press(option: Option) {
      pressed = option;
      onChange();
      if (!sending) void run();
    },
    /** The book's cover changed elsewhere: what is pressed next is sent. */
    forget() {
      current = undefined;
      pressed = undefined;
      onChange();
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
