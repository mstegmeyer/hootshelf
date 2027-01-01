/** How the books of a year stand to the year's goal. */
export type GoalLine =
  { kind: "over" | "left"; books: number } | { kind: "reached" };

/**
 * What the moment of a finished book says about its year: the books finished
 * in it and how far the goal is. Nothing for a book whose day is not known.
 */
export function momentTexts({
  books,
  goal,
  dated,
}: {
  books: number;
  goal: number | null;
  dated: boolean;
}): { count: number; goal: GoalLine | null } | null {
  if (!dated) return null;
  const line = (): GoalLine | null => {
    if (goal === null) return null;
    if (books === goal) return { kind: "reached" };
    return books > goal
      ? { kind: "over", books: books - goal }
      : { kind: "left", books: goal - books };
  };
  return { count: books, goal: line() };
}
