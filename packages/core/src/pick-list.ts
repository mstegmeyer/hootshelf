import { fold } from "./fold.ts";

/** From how many values on a filter's list can be searched. */
export const searchFrom = 8;

/** How many values stand under "Used most". */
const mostUsedCount = 3;

/** How many people are offered before "Someone else…". */
const recentCount = 4;

/** The options with `search` in their label, those starting with it first. */
export function findOptions<T extends { label: string }>(
  options: readonly T[],
  search: string,
): T[] {
  const wanted = fold(search.trim());
  const found = options.filter((option) => fold(option.label).includes(wanted));
  const starts = (option: T) => fold(option.label).startsWith(wanted);
  return [...found.filter(starts), ...found.filter((o) => !starts(o))];
}

/** The options that most books have, most first. */
export const mostUsed = <T extends { count: number }>(
  options: readonly T[],
): T[] =>
  options
    .filter((option) => option.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, mostUsedCount);

/**
 * The people offered at once: those with the latest loans, with the chosen
 * one in front if it is not among them. Everyone, in the order given, when
 * they are few.
 */
export function recentPeople<
  T extends { id: string; lastLoanOn: string | null },
>(
  people: readonly T[],
  chosenId: string | undefined,
  count = recentCount,
): T[] {
  if (people.length <= count) return [...people];
  const recent = [...people]
    .sort((a, b) => (b.lastLoanOn ?? "").localeCompare(a.lastLoanOn ?? ""))
    .slice(0, count);
  const chosen = people.find((person) => person.id === chosenId);
  return chosen && !recent.includes(chosen) ? [chosen, ...recent] : recent;
}

/** Whether `text` can become a new person: nobody has this name yet. */
export const isNewName = (people: readonly { name: string }[], text: string) =>
  text.trim() !== "" &&
  !people.some((person) => fold(person.name) === fold(text.trim()));
