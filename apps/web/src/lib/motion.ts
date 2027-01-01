/** A time of the stylesheet, which is built as `.52s` where it says `520ms`. */
export const milliseconds = (time: string) =>
  Number.parseFloat(time) * (time.endsWith("ms") ? 1 : 1000);

const token = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** For `animate()`: as long as every fade. */
export const fadeTiming = () => ({
  duration: milliseconds(token("--d-quick")),
});

/** For `animate()`: the time and the curve of one spring, cut by reduced motion. */
export function springTiming(spring: "snap" | "bounce" | "settle") {
  const easing = token(`--ease-${spring}`);
  return {
    duration: milliseconds(token(`--d-${spring}`)),
    // `animate()` throws at what a browser from before `linear()` cannot read.
    easing: CSS.supports("animation-timing-function", easing) ? easing : "ease",
  };
}
