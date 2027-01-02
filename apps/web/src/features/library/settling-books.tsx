import {
  Component,
  type CSSProperties,
  createRef,
  type ReactNode,
} from "react";
import { cn } from "../../lib/cn";
import { fadeTiming, springTiming } from "../../lib/motion";

const dimAfter = { "--dim-after": "150ms" } as CSSProperties;

type Place = { element: HTMLElement; rect: DOMRect; opacity: number };
type Before = { places: Map<string, Place>; frameBottom: number };

const booksIn = (box: Element) => [
  ...box.querySelectorAll<HTMLElement>("[data-settles]"),
];
const idOf = (book: HTMLElement) => book.dataset.settles ?? "";
const frameOf = (box: Element) =>
  box.querySelector<HTMLElement>("[data-settles-frame]");

/** In sight, or outside it by no more than `screens`. */
const isNear = ({ top, bottom }: DOMRect, screens: number) =>
  bottom > -screens * innerHeight && top < (1 + screens) * innerHeight;

/** The movement that a book, or the frame around them, has been given last. */
const moving = new WeakMap<Element, Animation>();

/** Where the books are right now, also those that are leaving: one may come back. */
function look(box: Element): Before {
  const places = new Map<string, Place>();
  for (const element of booksIn(box)) {
    const rect = element.getBoundingClientRect();
    if (!isNear(rect, 1)) continue;
    const opacity = Number(getComputedStyle(element).opacity);
    places.set(idOf(element), { element, rect, opacity });
  }
  return {
    places,
    frameBottom: frameOf(box)?.getBoundingClientRect().bottom ?? 0,
  };
}

/** Takes the books from where they were to where React has put them. */
function settle(box: Element, leaving: Element, before: Before) {
  const { places, frameBottom } = before;
  const fade = fadeTiming();
  const spring = springTiming("settle");
  const move = (element: Element, keyframes: PropertyIndexedKeyframes) =>
    moving.set(element, element.animate(keyframes, spring));

  const frame = frameOf(box);
  if (frame) {
    moving.get(frame)?.cancel();
    const { top, height } = frame.getBoundingClientRect();
    // It cuts off what is below it, where books may still come from.
    const from = Math.min(frameBottom, 2 * innerHeight) - top;
    if (from > height) move(frame, { height: [`${from}px`, `${height}px`] });
  }

  const displaced = booksIn(box).filter((book) => {
    if (book.parentElement === leaving) return false;
    const was = places.get(idOf(book));
    const { left, top } = book.getBoundingClientRect();
    const stays =
      was?.element === book && was.rect.left === left && was.rect.top === top;
    if (stays) places.delete(idOf(book));
    return !stays;
  });
  // All of them before the first is measured, so that there is one layout only.
  for (const book of displaced) moving.get(book)?.cancel();
  const arrivals = displaced.map(
    (book) => [book, book.getBoundingClientRect()] as const,
  );
  const origin = box.getBoundingClientRect();

  for (const [book, rect] of arrivals) {
    const was = places.get(idOf(book));
    if (was && isNear(rect, 1)) {
      const way = `${was.rect.left - rect.left}px ${was.rect.top - rect.top}px`;
      move(book, { translate: [way, "0px 0px"] });
      if (was.element !== book) {
        was.element.remove();
        book.animate({ opacity: [was.opacity, 1] }, fade);
      }
      places.delete(idOf(book));
    } else if (isNear(rect, 0)) {
      book.animate({ opacity: [0, 1] }, fade);
    }
  }

  for (const { element, rect, opacity } of places.values()) {
    if (element.parentElement === leaving || !isNear(rect, 0)) continue;
    // One that is still in the list has gone far out of sight.
    const picture = element.isConnected
      ? (element.cloneNode(true) as HTMLElement)
      : element;
    moving.get(picture)?.cancel();
    Object.assign(picture.style, {
      position: "absolute",
      left: `${rect.left - origin.left}px`,
      top: `${rect.top - origin.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
    });
    leaving.append(picture);
    picture.animate(
      { opacity: [opacity, 0] },
      { ...fade, fill: "forwards" },
    ).onfinish = () => picture.remove();
  }
}

/**
 * Around the library's books, each with `data-settles`. When `cause` changes,
 * those that stay move to their new place, and the others fade. A class,
 * because only `getSnapshotBeforeUpdate` sees the list right before React
 * changes it, with whatever is moving there.
 */
export class SettlingBooks extends Component<{
  /** What the list depends on; nothing moves from or to a list without one. */
  cause: string | undefined;
  /** Whether the books are still those of the filter before. */
  outdated: boolean;
  children: ReactNode;
}> {
  private readonly box = createRef<HTMLDivElement>();
  private readonly leaving = createRef<HTMLUListElement>();

  override getSnapshotBeforeUpdate({ cause }: { cause: string | undefined }) {
    const isNew =
      cause !== undefined &&
      this.props.cause !== undefined &&
      cause !== this.props.cause;
    return isNew && this.box.current ? look(this.box.current) : null;
  }

  override componentDidUpdate(
    _props: unknown,
    _state: unknown,
    before: Before | null,
  ) {
    const { box, leaving } = this;
    if (before && box.current && leaving.current)
      settle(box.current, leaving.current, before);
  }

  override render() {
    const { outdated, children } = this.props;
    return (
      <div
        ref={this.box}
        style={dimAfter}
        className={cn(
          // Both the list and the books that leave it count on its width.
          "@container relative",
          outdated
            ? "opacity-60 [transition:opacity_var(--d-quick)_var(--dim-after)]"
            : "transition-opacity",
        )}
      >
        {/* Before the books, which pass over it. */}
        <ul
          ref={this.leaving}
          aria-hidden
          inert
          className="absolute inset-0 overflow-x-clip"
        />
        {children}
      </div>
    );
  }
}
