export type GoalKind = "books" | "pages";

/** `most` is as far as holding the button makes sense; the web takes more. */
export const goalSteps = {
  books: { step: 1, most: 500 },
  pages: { step: 100, most: 200_000 },
} as const;
