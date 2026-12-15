import type { DownloadResult } from "./files.ts";

/** What a hand download's outcome says to the person: a `common` text key and whether the library should refresh, or null when nothing needs saying. */
export function explainOutcome(
  result: DownloadResult,
): { key: "errors.network" | "errors.generic"; refresh: boolean } | null {
  if (result === "unreachable") return { key: "errors.network", refresh: true };
  if (result === "refused") return { key: "errors.generic", refresh: false };
  return null;
}
