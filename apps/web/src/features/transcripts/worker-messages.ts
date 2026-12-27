import type { TranscriptLine } from "@hootshelf/core";

/** A stretch of the book's lines that will not change any more. */
export type Piece = { from: number; to: number; lines: TranscriptLine[] };

export type ToWorker = {
  /** The model's name. */
  model: string;
  language: string;
  from: number;
  tracks: { url: string; duration: number }[];
};

export type FromWorker =
  /** Bytes of the model. */
  | { type: "loading"; loaded: number; total: number }
  /** The audio cannot be read right now; the worker keeps trying. */
  | { type: "away" }
  | { type: "progress"; position: number }
  | { type: "piece"; piece: Piece }
  | { type: "finished" }
  | {
      type: "failed";
      reason: "noModel" | "unreadable" | "broken";
      message: string;
    };
