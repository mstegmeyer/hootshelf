import type { Option } from "./choices";
import type { RowLookup } from "./lookups";

/** Where an item of an import stands on the page. */
export type Group = "ready" | "decision" | "here" | "problem";

export function groupOf(
  item: {
    proposal: "new" | "attach" | "skip";
    problem: { code: string } | null;
    matches: readonly unknown[];
  },
  lookup: RowLookup<unknown, unknown> | undefined,
  chosen: Option | undefined,
): Group {
  if (chosen !== undefined) return "ready";
  if (item.problem) {
    if (item.problem.code === "duplicate_file") return "here";
    return item.problem.code === "format_exists" ? "decision" : "problem";
  }
  const isUncertain = item.proposal === "new" && item.matches.length > 0;
  return isUncertain || lookup?.state === "unsure" ? "decision" : "ready";
}
