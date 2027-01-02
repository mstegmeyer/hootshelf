/** On a cover that `styles.css` lets the browser move from page to page. */
const onItsWay = "data-travelling";

/** The book whose cover was pressed last, and which of its covers on the page. */
let pressed: { bookId: string; index: number } | undefined;
let hasDeparted = false;

const coversOf = (bookId: string) =>
  [...document.querySelectorAll<HTMLElement>("[data-travels]")].filter(
    ({ dataset }) => dataset.travels === bookId,
  );

function isInSight(element: Element) {
  const { left, top, right, bottom } = element.getBoundingClientRect();
  return right > 0 && bottom > 0 && left < innerWidth && top < innerHeight;
}

/**
 * Never more than one: of two covers on their way the browser moves neither,
 * and does not fade the page either.
 */
function mark(cover: Element | undefined) {
  for (const other of document.querySelectorAll(`[${onItsWay}]`))
    other.removeAttribute(onItsWay);
  if (!cover || !isInSight(cover)) return false;
  cover.setAttribute(onItsWay, "");
  return true;
}

function pressedCover() {
  if (!pressed) return;
  const covers = coversOf(pressed.bookId);
  // The book's own page has only one.
  return covers[pressed.index] ?? covers[0];
}

/** For the click on a link to a book that has a cover with `travels` in it. */
export function travelTo(bookId: string, link: Element) {
  const index = coversOf(bookId).findIndex((cover) => link.contains(cover));
  pressed = { bookId, index };
}

/** Right before the router starts the view transition. */
export function coverDeparts(from: string, to: string) {
  const isJourney = pressed && [from, to].includes(`/books/${pressed.bookId}`);
  hasDeparted = mark(isJourney ? pressedCover() : undefined);
}

/** When the new page is there and scrolled to its place. */
export function coverArrives() {
  if (hasDeparted) mark(pressedCover());
  hasDeparted = false;
}
