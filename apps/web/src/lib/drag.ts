import { useEffect, useRef, useState } from "react";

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

/** Until then a click is still a click. */
export const isDrag = (x: number, y: number) => Math.hypot(x, y) >= 7;

const edge = 60;

/** How far to scroll per frame with the pointer at `at` between two edges. */
export function scrollStep(at: number, start: number, end: number) {
  const near = (distance: number) =>
    Math.max(0, Math.min(edge, edge - distance)) / 4;
  return near(end - at) - near(at - start);
}

type Point = { x: number; y: number };

const closest = (at: Point, selector: string) =>
  document
    .elementsFromPoint(at.x, at.y)
    .map((element) => element.closest<HTMLElement>(selector))
    .find(Boolean) ?? null;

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

/**
 * Dragging with our own pointer events: the browser's drag and drop cannot be
 * styled and does nothing on touch. A finger drags only from an element with
 * `data-grip`, which needs `touch-action: none`; elsewhere it scrolls.
 */
export function useDrag(options: {
  onDrop(item: string, target: string, at: Point): void;
  /** Draws the gap while the pointer moves. */
  onOver?(target: string | null, at: Point): void;
}) {
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const latest = useRef(options);
  latest.current = options;
  const cancel = useRef<() => void>(undefined);
  useEffect(() => () => cancel.current?.(), []);

  const start = (key: string, event: React.PointerEvent<Element>) => {
    const element = event.currentTarget as HTMLElement;
    const isTouch = event.pointerType === "touch";
    if (event.button !== 0) return;
    if (isTouch && !(event.target as Element).closest("[data-grip]")) return;
    // No text selection and no drag of the browser's own.
    event.preventDefault();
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
    const end = (drop: boolean) => {
      cancel.current = undefined;
      listeners.abort();
      cancelAnimationFrame(frame);
      if (!ghost) return;
      swallowClick();
      setDragging(null);
      setOver(null);
      latest.current.onOver?.(null, at);
      const dropped = drop ? closest(at, "[data-drop]")?.dataset.drop : null;
      if (dropped) {
        ghost.remove();
        latest.current.onDrop(key, dropped, at);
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

    on("pointermove", (move) => {
      at = { x: move.clientX, y: move.clientY };
      if (!ghost) {
        if (!isDrag(at.x - from.x, at.y - from.y)) return;
        ghost = ghostOf(element);
        if (!reducedMotion()) ghost.style.rotate = "5deg";
        setDragging(key);
        frame = requestAnimationFrame(look);
      }
      ghost.style.translate = `${at.x - from.x}px ${at.y - from.y}px`;
    });
    on("pointerup", () => end(true));
    on("pointercancel", () => end(false));
    on("blur", () => end(false));
    on("keydown", (press) => {
      if (press.key !== "Escape" || !ghost) return;
      press.preventDefault();
      press.stopPropagation();
      end(false);
    });
    cancel.current = () => end(false);
  };

  return {
    dragging,
    over,
    itemProps: (key: string) => ({
      "data-drag": key,
      onPointerDown: (event: React.PointerEvent<Element>) => start(key, event),
    }),
    targetProps: (key: string) => ({ "data-drop": key }),
  };
}
