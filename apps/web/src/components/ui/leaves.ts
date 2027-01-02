/** The animations inside the element, such as the ring of a button at work. */
const animationsInside = (element: HTMLElement) =>
  element
    .getAnimations({ subtree: true })
    .map((animation) => ({
      animation,
      name: (animation as CSSAnimation).animationName,
      target: (animation.effect as KeyframeEffect).target,
      time: animation.currentTime,
    }))
    .filter(({ target }) => target !== element);

/**
 * For the `ref` of a window, a menu or a message, whose classes say under
 * `data-leaving:` how it leaves.
 *
 * It is taken out at once, however it closes, so the page has the clicks, the
 * focus and the keys back before anything moves. What leaves is a picture of
 * it: the same element, put back where it was with what it showed last, and
 * inert.
 */
export function leaves(element: HTMLElement | null) {
  if (!element) return;
  return () => {
    // Radix places a menu with a box around it.
    const whole =
      element.closest<HTMLElement>("[data-radix-popper-content-wrapper]") ??
      element;
    const place = document.createComment("");
    whole.before(place);
    const { left, width, opacity, scale, transform, translate } =
      getComputedStyle(element);
    const now = {
      // The middle of the screen moves when the page gets its scrollbar back.
      left,
      width,
      // It may still be on its way in.
      opacity,
      scale,
      transform,
      translate,
    };
    const scrolled = [element, ...element.querySelectorAll("*")]
      .map((part) => ({
        part,
        to: { top: part.scrollTop, left: part.scrollLeft },
      }))
      .filter(({ to }) => to.top !== 0 || to.left !== 0);
    const running = animationsInside(element);

    // By then React has taken it out, and nothing was drawn in between.
    queueMicrotask(() => {
      // React also takes a ref back from an element that stays.
      if (whole.isConnected) {
        place.remove();
        return;
      }
      whole.inert = true;
      whole.ariaHidden = "true";
      element.setAttribute("data-leaving", "");
      // Nothing that looks for an open window or list may find this one.
      for (const part of whole.querySelectorAll("[role]"))
        part.removeAttribute("role");
      whole.removeAttribute("role");
      Object.assign(element.style, now);
      place.replaceWith(whole);
      for (const { part, to } of scrolled)
        part.scrollTo({ ...to, behavior: "instant" });
      // They all start again with an element that is put back.
      for (const { animation, name, target } of animationsInside(element)) {
        const before = running.find(
          (other) => other.target === target && other.name === name,
        );
        if (before) animation.currentTime = before.time;
        else animation.finish();
      }
      void Promise.allSettled(
        element.getAnimations().map(({ finished }) => finished),
      ).then(() => whole.remove());
    });
  };
}
