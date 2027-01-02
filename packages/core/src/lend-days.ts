import { fromIsoDate, toIsoDate } from "./dates.ts";

/** The due days offered when lending: none, in two weeks and in four. */
export function lendDays(today: string): [null, string, string] {
  const after = (days: number) => {
    const day = fromIsoDate(today);
    day.setDate(day.getDate() + days);
    return toIsoDate(day);
  };
  return [null, after(14), after(28)];
}
