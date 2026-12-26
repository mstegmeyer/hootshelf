import { useEffect, useState } from "react";

/** When no report comes for this long, the audio stands still. */
const reportsWithinMs = 1000;

/**
 * The player's time, advanced on every frame while playing. The engine reports
 * the place only every half second, which makes a bar drawn from it jump.
 * `ceiling` stops the guess at the end of what is shown until the next report.
 */
export function useSmoothTime(
  time: number,
  playing: boolean,
  rate: number,
  ceiling: number,
): number {
  const [now, setNow] = useState(time);

  useEffect(() => {
    setNow(time);
    if (!playing) return;
    const from = Date.now();
    let frame = requestAnimationFrame(function tick() {
      const passed = Math.min(reportsWithinMs, Date.now() - from);
      setNow(Math.min(ceiling, time + passed * rate));
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [time, playing, rate, ceiling]);

  return playing ? Math.max(time, now) : time;
}
