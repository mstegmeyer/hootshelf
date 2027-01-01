import { useCallback, useEffect, useRef, useState } from "react";

/** Where a thing lies along the direction of its list. */
export type Box = { key: string; start: number; end: number };
export type Beside = { before: string } | { after: string };

/**
 * The neighbour to put `moved` beside when it is dropped at `at`; null where it
 * would stay. `boxes` are in the order of the list.
 */
export function besideAt(
  boxes: readonly Box[],
  at: number,
  moved: string,
): Beside | null {
  const others = boxes.filter(({ key }) => key !== moved);
  const passed = others.filter(({ start, end }) => (start + end) / 2 < at);
  const index = passed.length;
  if (index === boxes.findIndex(({ key }) => key === moved)) return null;
  const before = others[index - 1];
  if (before) return { after: before.key };
  const first = others[0];
  return first ? { before: first.key } : null;
}

type Rect = {
  key: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
};

/**
 * `besideAt` for a grid read line by line, whose lines share their top. In a
 * single column the height decides.
 */
export function besideInGrid(
  rects: readonly Rect[],
  at: { x: number; y: number },
  moved: string,
): Beside | null {
  if (rects.every(({ left }) => left === rects[0]?.left)) {
    const rows = rects.map(({ key, top, bottom }) => ({
      key,
      start: top,
      end: bottom,
    }));
    return besideAt(rows, at.y, moved);
  }
  const tops = [...new Set(rects.map(({ top }) => top))];
  // Laid end to end, no line reaches into the next.
  const line = 1_000_000;
  const under = Math.max(0, tops.filter((top) => top <= at.y).length - 1);
  return besideAt(
    rects.map(({ key, left, right, top }) => {
      const before = tops.indexOf(top) * line;
      return { key, start: before + left, end: before + right };
    }),
    under * line + at.x,
    moved,
  );
}

/** Until then a click is still a click. */
export const isDrag = (x: number, y: number) => Math.hypot(x, y) >= 7;

const edge = 60;

/** How long a finger rests on a thing without a grip until it is lifted. */
const holdToLift = 400;

/** How far to scroll per frame with the pointer at `at` between two edges. */
export function scrollStep(at: number, start: number, end: number) {
  const near = (distance: number) =>
    Math.max(0, Math.min(edge, edge - distance)) / 4;
  return near(end - at) - near(at - start);
}

type Point = { x: number; y: number };

/** Only what lies on top: a bar or a message hides what is behind it. */
const closest = (at: Point, selector: string) =>
  document.elementFromPoint(at.x, at.y)?.closest<HTMLElement>(selector) ?? null;

function scroll(target: HTMLElement | null, at: Point) {
  window.scrollBy(0, scrollStep(at.y, 0, window.innerHeight));
  if (!target) return;
  const { left, right } = target.getBoundingClientRect();
  target.scrollLeft += scrollStep(at.x, left, right);
}

/** The copy that hangs on the pointer. */
function ghostOf(element: HTMLElement) {
  const { left, top, width, height } = element.getBoundingClientRect();
  const ghost = element.cloneNode(true) as HTMLElement;
  for (const name of ["data-drag", "href", "id"]) ghost.removeAttribute(name);
  ghost.setAttribute("aria-hidden", "true");
  ghost.inert = true;
  Object.assign(ghost.style, {
    position: "fixed",
    left: `${left}px`,
    top: `${top}px`,
    width: `${width}px`,
    height: `${height}px`,
    zIndex: "80",
    pointerEvents: "none",
    filter: "drop-shadow(0 18px 16px rgb(0 0 0 / .35))",
  });
  document.body.append(ghost);
  return ghost;
}

const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function flyBack(ghost: HTMLElement) {
  if (reducedMotion()) return ghost.remove();
  ghost.style.transition =
    "translate var(--d-snap) var(--ease-snap), rotate var(--d-snap) var(--ease-snap)";
  ghost.style.translate = "0 0";
  ghost.style.rotate = "0deg";
  ghost.addEventListener("transitionend", () => ghost.remove());
  setTimeout(() => ghost.remove(), 600);
}

/** A drop ends in a click on what was dragged, which is not meant. */
function swallowClick() {
  const swallow = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener("click", swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", swallow, true));
}

/** A drag that is given up is still held: letting go is to click nothing. */
function swallowClickAfterRelease(pointerId: number) {
  const waiting = new AbortController();
  const on = (type: "pointerup" | "pointerdown", listener: () => void) =>
    window.addEventListener(
      type,
      (event) => {
        if (event.pointerId !== pointerId) return;
        waiting.abort();
        listener();
      },
      { signal: waiting.signal, capture: true },
    );
  on("pointerup", swallowClick);
  // Pressed again, it was let go unseen.
  on("pointerdown", () => {});
}

/**
 * Dragging with our own pointer events: the browser's drag and drop cannot be
 * styled and does nothing on touch. A finger drags from an element with
 * `data-grip`, which needs `touch-action: none`, or after resting on a thing
 * with `hold`; elsewhere it scrolls.
 */
export function useDrag(options: {
  /** False where the thing is not taken: it flies back. */
  onDrop(item: string, target: string, at: Point): unknown;
  /** Draws the gap while the pointer moves. */
  onOver?(target: string | null, at: Point): void;
}) {
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const latest = useRef(options);
  latest.current = options;
  // The one pointer that holds something; no other takes a thing meanwhile.
  const held = useRef<{ pointerId: number; cancel: () => void }>(undefined);
  useEffect(() => () => held.current?.cancel(), []);
  const lifted = useRef(false);
  useEffect(() => {
    // A lifted thing moves and the page does not. WebKit heeds this only from
    // a listener that was there before the finger came down.
    const stay = (event: TouchEvent) => {
      if (lifted.current) event.preventDefault();
    };
    window.addEventListener("touchmove", stay, { passive: false });
    return () => window.removeEventListener("touchmove", stay);
  }, []);

  const start = (
    key: string,
    event: React.PointerEvent<Element>,
    hold: boolean,
  ) => {
    const element = event.currentTarget as HTMLElement;
    const isTouch = event.pointerType === "touch";
    if (event.button !== 0) return;
    const rests = isTouch && !(event.target as Element).closest("[data-grip]");
    if (rests && !hold) return;
    const { pointerId } = event;
    if (held.current) {
      if (held.current.pointerId !== pointerId) return;
      held.current.cancel();
    }
    // No text selection and no drag of the browser's own.
    if (!rests) event.preventDefault();
    const from = { x: event.clientX, y: event.clientY };
    let at = from;
    let ghost: HTMLElement | undefined;
    let target: HTMLElement | null = null;
    let frame = 0;
    const listeners = new AbortController();

    const look = () => {
      target = closest(at, "[data-drop]");
      setOver(target?.dataset.drop ?? null);
      scroll(target, at);
      latest.current.onOver?.(target?.dataset.drop ?? null, at);
      frame = requestAnimationFrame(look);
    };
    const lift = () => {
      lifted.current = true;
      ghost = ghostOf(element);
      if (!reducedMotion()) ghost.style.rotate = "5deg";
      setDragging(key);
      frame = requestAnimationFrame(look);
    };
    const resting = rests ? setTimeout(lift, holdToLift) : undefined;
    const end = (how: "drop" | "cancel" | "lost") => {
      held.current = undefined;
      lifted.current = false;
      clearTimeout(resting);
      listeners.abort();
      cancelAnimationFrame(frame);
      if (!ghost) return;
      if (how === "drop") swallowClick();
      if (how === "cancel") swallowClickAfterRelease(pointerId);
      setDragging(null);
      setOver(null);
      latest.current.onOver?.(null, at);
      const dropped =
        how === "drop" ? closest(at, "[data-drop]")?.dataset.drop : null;
      if (dropped && latest.current.onDrop(key, dropped, at) !== false) {
        ghost.remove();
      } else {
        flyBack(ghost);
      }
    };
    const on = <K extends keyof WindowEventMap>(
      type: K,
      listener: (event: WindowEventMap[K]) => void,
    ) =>
      window.addEventListener(type, listener, {
        signal: listeners.signal,
        capture: true,
      });

    const onOwn = (
      type: "pointermove" | "pointerup" | "pointercancel",
      listener: (event: PointerEvent) => void,
    ) =>
      on(type, (event) => {
        if (event.pointerId === pointerId) listener(event);
      });

    onOwn("pointermove", (move) => {
      // Let go unseen, as when a menu opened over the page.
      if (move.buttons === 0) return end("lost");
      at = { x: move.clientX, y: move.clientY };
      if (!ghost) {
        if (!isDrag(at.x - from.x, at.y - from.y)) return;
        // A finger that moves before the thing is up is scrolling.
        if (rests) return end("lost");
        lift();
      }
      if (ghost)
        ghost.style.translate = `${at.x - from.x}px ${at.y - from.y}px`;
    });
    onOwn("pointerup", () => end("drop"));
    onOwn("pointercancel", () => end("lost"));
    on("blur", () => end("cancel"));
    // A window or a menu that opens takes the drag with it.
    const onFocusIn = (focus: FocusEvent) => {
      const into = focus.target instanceof Element ? focus.target : null;
      if (into?.closest('[role="dialog"], [role="alertdialog"], [role="menu"]'))
        end("cancel");
    };
    window.addEventListener("focusin", onFocusIn, {
      signal: listeners.signal,
    });
    // A long press would open the browser's menu, or the thing's own.
    if (rests) {
      on("contextmenu", (menu) => {
        menu.preventDefault();
        menu.stopPropagation();
      });
    }
    on("keydown", (press) => {
      if (press.key !== "Escape" || !ghost) return;
      press.preventDefault();
      press.stopPropagation();
      end("cancel");
    });
    held.current = { pointerId, cancel: () => end("lost") };
  };

  return {
    dragging,
    over,
    /** Gives up what is held, as when the thing is gone. */
    cancel: useCallback(() => held.current?.cancel(), []),
    itemProps: (key: string, { hold = false } = {}) => ({
      "data-drag": key,
      onPointerDown: (event: React.PointerEvent<Element>) =>
        start(key, event, hold),
    }),
    targetProps: (key: string) => ({ "data-drop": key }),
  };
}
