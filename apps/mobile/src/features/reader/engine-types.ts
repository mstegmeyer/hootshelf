import type { Ref } from "react";
import type { PositionMark, TocLink } from "../../data/pages.ts";
import type { Typeface } from "../../data/reader-settings.ts";
import type { VisibleRange } from "./reader-support";

export type Look = {
  textSize: number;
  theme: "light" | "sepia" | "dark";
  page: string;
  ink: string;
  typeface: Typeface;
  columns: 1 | 2;
};

/** Where the reader is: the Readium locator as JSON, its file and its total progression. */
export type Place = { locator: string; href: string; fraction: number };

export type Target =
  | { locator: string }
  | { fraction: number }
  | { href: string };

export type Hit = {
  locator: string;
  fraction: number | null;
  chapter: string | null;
  before: string;
  match: string;
  after: string;
};

export type HitPage = {
  hits: Hit[];
  more: boolean;
  total: number | null;
  supported: boolean;
};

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
  onReady(publication: {
    contents: TocLink[];
    positions: PositionMark[];
  }): void;
  /** Right before the engine goes to the saved place itself, because the saved one is gone from a replaced file. */
  onRestoring(): void;
  onMove(place: Place): void;
  onVisibleRange(range: VisibleRange): void;
  onCenterTap(): void;
  onError(): void;
};
