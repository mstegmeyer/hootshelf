import { nativeWait } from "../car/car-module.ts";

/**
 * Runs `task` after `ms`, also in the car while the iPhone is locked: React
 * Native runs timers of up to a second with the screen's refresh, which stands
 * still then. Returns what calls it off.
 */
export function after(ms: number, task: () => void): () => void {
  let off = false;
  const due = () => {
    if (!off) task();
  };
  const waited = nativeWait(ms);
  if (waited) void waited.then(due);
  else setTimeout(due, ms);
  return () => {
    off = true;
  };
}
