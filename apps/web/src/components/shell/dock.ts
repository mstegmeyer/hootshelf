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

/**
 * A message leaves by itself. At the page's end the page would slide down with
 * it, away from under a finger, so its room stays until the page is scrolled.
 */
function measureToast() {
  const { scrollHeight, style } = document.documentElement;
  const height = highest("toast", heightOf);
  const given = Number.parseFloat(style.getPropertyValue("--toast")) || 0;
  const end = Math.max(0, scrollHeight - innerHeight - (given - height));
  if (height < given && scrollY > end) {
    addEventListener("scroll", measureToast, { passive: true, once: true });
  } else {
    set("--toast", height);
  }
}

const measure: Record<Part, () => void> = {
  dock: () => set("--dock", highest("dock", topOf)),
  bar: () => set("--bar", highest("bar", heightOf)),
  toast: measureToast,
};

let observer: ResizeObserver | undefined;

/**
 * For the `ref` of what stands there. `--dock` is how far the top of the dock
 * is from the bottom of the window, `--bar` and `--toast` are heights, 0
 * without one: whatever has to keep clear counts from these.
 */
export function useDock(part: Part): RefCallback<HTMLElement> {
  return useCallback(
    (element) => {
      if (!element) return;
      observer ??= new ResizeObserver(() => {
        for (const part of Object.values(measure)) part();
      });
      standing[part].add(element);
      observer.observe(element);
      // Only its own: the others may be half drawn now, and not change again.
      measure[part]();
      return () => {
        standing[part].delete(element);
        observer?.unobserve(element);
        measure[part]();
      };
    },
    [part],
  );
}
