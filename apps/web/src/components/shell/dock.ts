import { type RefCallback, useCallback } from "react";

/**
 * What stands over the page at the bottom of the window: the dock with the
 * player and the phone's menu, above it the library's selection bar, and above
 * both a message.
 */
type Part = "dock" | "bar" | "toast";

const standing: Record<Part, Set<HTMLElement>> = {
  dock: new Set(),
  bar: new Set(),
  toast: new Set(),
};

const heightOf = (element: HTMLElement) =>
  element.getBoundingClientRect().height;

/** From the bottom of the window, which does not move with a phone's keyboard. */
const topOf = (element: HTMLElement) =>
  heightOf(element) + Number.parseFloat(getComputedStyle(element).bottom);

const highest = (part: Part, measure: (element: HTMLElement) => number) =>
  Math.max(0, ...[...standing[part]].map(measure));

function set(name: string, value: number) {
  const { style } = document.documentElement;
  const length = `${value}px`;
  if (style.getPropertyValue(name) !== length) style.setProperty(name, length);
}

const heights: Record<Part, number> = { dock: 0, bar: 0, toast: 0 };

/**
 * A message leaves by itself, and so does the word that something is done. At
 * the page's end the page would slide down with them, away from under a finger,
 * so their room stays until the page is scrolled.
 */
function giveRoom() {
  const { scrollHeight, style } = document.documentElement;
  const room = heights.dock + heights.bar + heights.toast;
  const given = Number.parseFloat(style.getPropertyValue("--page-end")) || 0;
  const end = Math.max(0, scrollHeight - innerHeight - (given - room));
  if (room < given && scrollY > end) {
    addEventListener("scroll", giveRoom, { passive: true, once: true });
  } else {
    set("--page-end", room);
  }
}

function measure(...parts: Part[]) {
  for (const part of parts) {
    heights[part] = highest(part, part === "dock" ? topOf : heightOf);
  }
  set("--dock", heights.dock);
  set("--bar", heights.bar);
  giveRoom();
}

let observer: ResizeObserver | undefined;

/**
 * For the `ref` of what stands there. `--dock` is how far the top of the dock
 * is from the bottom of the window and `--bar` a height, 0 without one: what
 * stands above them counts from these. `--page-end` is the room for all three
 * at the end of the page.
 */
export function useDock(part: Part): RefCallback<HTMLElement> {
  return useCallback(
    (element) => {
      if (!element) return;
      observer ??= new ResizeObserver(() => measure("dock", "bar", "toast"));
      standing[part].add(element);
      observer.observe(element);
      // Only its own: the others may be half drawn now, and not change again.
      measure(part);
      return () => {
        standing[part].delete(element);
        observer?.unobserve(element);
        measure(part);
      };
    },
    [part],
  );
}
