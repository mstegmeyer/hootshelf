import type { Ref } from "react";
import type { highlightDecorations } from "../../data/highlights.ts";
import type { Chapter, PositionMark } from "../../data/pages.ts";
import type {
  LineSpacing,
  Margins,
  Typeface,
} from "../../data/reader-settings.ts";
import type {
  ReaderSelection,
  ShownText,
  VisibleRange,
} from "./reader-support";
import type { Hit, HitPage } from "./search-store.ts";

export type { Hit, HitPage };

export type Look = {
  textSize: number;
  theme: "light" | "sepia" | "dark";
  page: string;
  ink: string;
  /** The colour that marks a search hit's text. */
  mark: string;
  typeface: Typeface;
  lineSpacing: LineSpacing;
  margins: Margins;
  columns: 1 | 2;
};

/** Where the reader is: its locator (the Readium locator as JSON; for a PDF the page index as text), its file (for a PDF the page index too) and the share of the book before it. */
export type Place = {
  locator: string;
  href: string;
  fraction: number;
  /** An EPUB's `fraction` is counted by the text, which visible ranges are not. */
  epub?: {
    /** The share of the book before the end of the screen. */
    end: number;
    /** Readium's total progression, as in the visible ranges. */
    screen: number;
    /** False until the text of the page is known: `fraction` and `end` are estimates. */
    counted: boolean;
  };
};

export type Target =
  | { locator: string }
  | { fraction: number }
  /** A contents entry's `href`. */
  | { href: string };

export type EngineHandle = {
  goTo(target: Target): void;
  search(query: string): Promise<HitPage>;
  searchMore(): Promise<HitPage>;
  cancelSearch(): void;
};

export type EngineProps = {
  ref?: Ref<EngineHandle>;
  uri: string;
  start: { locator: string; fraction: number } | null;
  look: Look;
  /** The search hit whose text is marked on its page (its locator), or null. */
  hit: string | null;
  onReady(publication: {
    chapters: Chapter[];
    /** Where an EPUB's files start, see `fileMarks` in core; empty for a PDF. */
    files: PositionMark[];
    /** The file's own page count where the reader shows the file's pages (a PDF); null where it shows the library's (an EPUB). */
    pages: number | null;
  }): void;
  /** The reader is about to arrive somewhere the person did not turn to, and the way back is kept (a link in a PDF). */
  onJumping(): void;
  /** Right before the engine goes to the saved place itself, because the saved one is gone from a replaced file (PDF). */
  onRestoring(): void;
  /** What was reported so far is not where the person is: the next location is a first one. */
  onStartingOver(): void;
  /** Right before the engine goes back to the place from before a relayout: its arrival is not a page turn and the way back stays. */
  onReturning(): void;
  /** Right before the engine goes to a jump's place a second time (EPUB). */
  onLandingAgain?(): void;
  onMove(place: Place): void;
  /** The last place again, now that the text of its page is known (EPUB). */
  onCounted?(place: Place): void;
  onVisibleRange(range: VisibleRange): void;
  /** The text of the page shown (EPUB). */
  onPage?(page: ShownText): void;
  onCenterTap(): void;
  /** The highlights to draw, and what they offer (EPUB). */
  highlights?: {
    decorations: ReturnType<typeof highlightDecorations>;
    /** The selection menu's own entries; empty leaves the platform's menu. */
    actions: { id: string; label: string }[];
    onSelection(selection: ReaderSelection): void;
    onTap(id: string): void;
  };
  onError(): void;
};
