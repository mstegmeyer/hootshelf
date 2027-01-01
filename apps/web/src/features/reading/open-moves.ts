import type { LastPage } from "./place-saver";
import type { MyReading } from "./queries";

/** The moves of a book that are on their way or can still be undone. */
type OpenMoves = {
  bookId: string;
  /** Gives up the last one if it has failed. */
  giveUp(): void;
  /**
   * Sends them for good, and rejects when the last one does not get through.
   * Answers with the last page when that has finished the book.
   */
  arrive(options?: { retries: boolean }): Promise<LastPage<MyReading> | null>;
};

const open = new Set<OpenMoves>();

/** Lists moves for the functions below, until the function it returns is called. */
export function listMoves(moves: OpenMoves) {
  open.add(moves);
  return () => {
    open.delete(moves);
  };
}

const movesOf = (bookId: string) =>
  [...open].filter((listed) => listed.bookId === bookId);

/** Gives up what has failed in a book, once its place is saved instead. */
export function giveUpFailed(bookId: string) {
  for (const listed of movesOf(bookId)) listed.giveUp();
}

/**
 * Waits for the moves of a book, which cannot be undone any more, for whoever
 * is about to change its status: a place that came later would be refused, or
 * logged onto the next read-through. Rejects with `PlaceNotSaved` when one
 * fails, as the change would take the place from the page together with the
 * offer to try again. What has failed before is tried once more, unless
 * `retries` is false because its place is being saved instead. Answers with the last page when that has finished the
 * book: the change comes in its place, and nobody was told of the finish.
 */
export async function awaitMoves(
  bookId: string,
  options?: { retries: boolean },
) {
  const answers = await Promise.all(
    movesOf(bookId).map((listed) => listed.arrive(options)),
  );
  return answers.find((answer) => answer !== null);
}

/**
 * Waits for every move, before signing out makes the server refuse them. One
 * that fails is given up: its requests have time limits of their own.
 */
export async function awaitAllMoves() {
  await Promise.allSettled([...open].map((listed) => listed.arrive()));
}
