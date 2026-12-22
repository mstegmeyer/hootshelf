import { dayIn } from "@hootshelf/core";
import type { BackupKeep } from "../../config.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

const mondayOf = (day: string) => {
  const ms = Date.parse(day);
  const daysSinceMonday = (new Date(ms).getUTCDay() + 6) % 7;
  return dayIn(ms - daysSinceMonday * DAY_MS);
};

const monthOf = (day: string) => day.slice(0, 7);

/**
 * Only weeks and months that have a backup count, so a server that was off for
 * a while keeps its old ones. One day can count for several rules.
 */
export function backupsToKeep(
  days: readonly string[],
  keep: BackupKeep,
): Set<string> {
  const newestFirst = [...days].sort().reverse();
  const rules = [
    { count: keep.daily, periodOf: (day: string) => day },
    { count: keep.weekly, periodOf: mondayOf },
    { count: keep.monthly, periodOf: monthOf },
  ];

  const kept = new Set<string>();
  for (const { count, periodOf } of rules) {
    let lastPeriod: string | undefined;
    let taken = 0;
    for (const day of newestFirst) {
      if (taken === count) break;
      const period = periodOf(day);
      if (period === lastPeriod) continue;
      lastPeriod = period;
      kept.add(day);
      taken++;
    }
  }
  return kept;
}
