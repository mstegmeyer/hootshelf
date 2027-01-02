import { type Kind, kinds } from "./year";

/** In place of a member, for the books of everybody at home. */
export const household = "household";

/** The Journal's state in the URL, so that going back restores it. */
export type JournalSearch = {
  /** The running year when left out. */
  year?: number;
  /** A member's id or `household`; you when left out. */
  who?: string;
  kind?: Kind;
  list?: "stopped";
};

export function parseJournalSearch(
  search: Record<string, unknown>,
): JournalSearch {
  const { year, who, kind, list } = search;
  return {
    year:
      Number.isInteger(year) && Number(year) > 0 && Number(year) <= 9999
        ? Number(year)
        : undefined,
    who: typeof who === "string" && who ? who : undefined,
    kind: kinds.find((one) => one === kind),
    list: list === "stopped" ? list : undefined,
  };
}
