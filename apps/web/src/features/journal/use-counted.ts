import { useEffect, useRef, useState } from "react";

/** As long as `--d-settle`, which reduced motion cuts and the build writes in seconds. */
function settleMs() {
  const time = getComputedStyle(document.documentElement)
    .getPropertyValue("--d-settle")
    .trim();
  return Number.parseFloat(time) * (time.endsWith("ms") ? 1 : 1000);
}

/**
 * The whole numbers of `targets`, which run to new ones instead of jumping.
 * What is there never counts as nothing on its way.
 */
export function useCounted(targets: readonly number[]): number[] {
  const [shown, setShown] = useState(targets);
  const last = useRef(targets);
  const goal = targets.join();

  useEffect(() => {
    const from = last.current;
    if (from.join() === goal) return;
    const to = goal.split(",").map(Number);
    const start = performance.now();
    const ms = settleMs();
    const step = (now: number) => {
      const left = Math.min(1, Math.max(0, 1 - (now - start) / ms)) ** 3;
      last.current = to.map((value, at) =>
        Math.round(value + ((from[at] ?? 0) - value) * left),
      );
      setShown(last.current);
      if (left > 0) frame = requestAnimationFrame(step);
    };
    let frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [goal]);

  return targets.map((target, at) =>
    target === 0 ? 0 : Math.max(1, shown[at] ?? target),
  );
}
