import { File } from "expo-file-system";
import { router } from "expo-router";
import { useState } from "react";
import { sendFile } from "../server/call.ts";
import type { Candidate } from "./add-book-flow.ts";

/** A cover chosen for a book not added yet: a catalogue's, or an own image. */
export type PickedCover =
  { url: string; previewUrl: string } | { file: string };

export type CoverRequest = {
  candidate: Candidate;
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
  const choose = (candidate: Candidate) => {
    request = {
      candidate,
      picked: pickedFor(candidate),
      onPick: (picked) => setChoice({ candidate, picked }),
    };
    router.push("/choose-cover");
  };
  return { pickedFor, choose };
}

/** Uploads an image of the phone as the book's cover. */
export const sendCover = (bookId: string, uri: string) =>
  sendFile(
    (api) => api.books[":id"].cover.$url({ param: { id: bookId } }),
    new File(uri),
    "PUT",
  );
