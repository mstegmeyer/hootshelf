/** The places a book's page can lead back to by name. */
type Area = "library" | "today" | "journal" | "people";

type Step = { pathname: string; index: number };
type Way = { area: Area; path: string; steps: number };

const areas: [RegExp, Area][] = [
  [/^\/library$/, "library"],
  [/^\/today$/, "today"],
  [/^\/(journal|reading|statistics)$/, "journal"],
  [/^\/(people(\/.*)?|loans|household)$/, "people"],
];

const bookIn = (pathname: string) => /^\/books\/([^/]+)$/.exec(pathname)?.[1];

/** By the step of the history that a book's page stands at. */
const ways = new Map<number, Way & { bookId: string }>();

export const forgetWays = () => ways.clear();

/** Called before every navigation. */
export function recordWay(from: Step | undefined, to: Step) {
  const bookId = bookIn(to.pathname);
  // Going back or staying in place keeps what was recorded on the way there.
  if (!bookId || !from || to.index <= from.index) return;
  const steps = to.index - from.index;
  const area = areas.find(([path]) => path.test(from.pathname))?.[1];
  // A book opened from a book leads back to where the first one was opened.
  const before = bookIn(from.pathname) ? ways.get(from.index) : undefined;
  if (area) {
    ways.set(to.index, { bookId, area, path: from.pathname, steps });
  } else if (before) {
    ways.set(to.index, { ...before, bookId, steps: before.steps + steps });
  } else ways.delete(to.index);
}

/** How a book's page at this step was reached; nothing when it was opened directly. */
export function wayTo(bookId: string, index: number): Way | undefined {
  const way = ways.get(index);
  if (way?.bookId !== bookId) return;
  const { area, path, steps } = way;
  return { area, path, steps };
}
