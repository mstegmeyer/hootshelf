import { springTiming } from "./motion";

type Box = Pick<
  DOMRect,
  "left" | "top" | "right" | "bottom" | "width" | "height"
>;

const isInSight = ({ left, top, right, bottom, width }: Box) =>
  width > 0 &&
  right > 0 &&
  bottom > 0 &&
  left < innerWidth &&
  top < innerHeight;

/** The move from one box onto the other, or null when nothing should move. */
export function flight(from: Box, to: Box): string | null {
  if (document.hidden) return null;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
  if (!isInSight(from) || !isInSight(to)) return null;
  return `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width}, ${to.height / from.height})`;
}

/**
 * Moves a picture of `from` onto `to`, above everything. Both stay where they
 * are and can be used. Measured now, so `from` may go right after.
 */
export function fly(from: Element, to: Element): HTMLElement | undefined {
  const start = from.getBoundingClientRect();
  const transform = flight(start, to.getBoundingClientRect());
  if (!transform) return;
  const picture = from.cloneNode(true) as HTMLElement;
  picture.removeAttribute("data-travels");
  picture.setAttribute("aria-hidden", "true");
  Object.assign(picture.style, {
    position: "fixed",
    left: `${start.left}px`,
    top: `${start.top}px`,
    width: `${start.width}px`,
    height: `${start.height}px`,
    margin: "0",
    zIndex: "100",
    pointerEvents: "none",
    transformOrigin: "0 0",
  });
  document.body.append(picture);
  const move = picture.animate([{ transform: "none" }, { transform }], {
    ...springTiming("settle"),
    fill: "forwards",
  });
  const done = () => picture.remove();
  move.finished.then(done, done);
  return picture;
}
