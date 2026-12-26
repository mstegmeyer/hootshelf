// From github.com/rjwittams/earshot at 1bbe47ea, src/types.ts and src/asr.ts (Apache 2.0, see LICENSE and README.md).

/** A recognised word with its time in the audio, in seconds. */
export interface Word {
  text: string;
  start: number;
  end: number;
}

export interface ChunkResult {
  text: string;
  words?: Word[];
  language?: string;
  timing?: Record<string, number>;
}

export interface TranscribeOptions {
  language?: string | null;
  mode?: string;
  timestamps?: boolean;
}

export type ChunkTiming = {
  features: number;
  encoder: number;
  decoder: number;
  tokens: number;
  align?: number;
};

export interface ChunkOptions extends TranscribeOptions {
  onToken?: (text: string) => void;
}

export interface TranscriberResult extends ChunkResult {
  tokens: number[];
  timing: ChunkTiming;
  alignmentError?: string | null;
  /** the decoder ran to its length limit without ending the text */
  capped?: boolean;
  /** the decoder stopped early, stuck repeating itself (the repeats dropped) */
  looped?: boolean;
}
