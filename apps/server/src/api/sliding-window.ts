/**
 * Counts events per key over a sliding window, for rate limits. Built once
 * per app instance so tests stay isolated.
 */
export function createSlidingWindow(windowMs: number, maxEntries = 10_000) {
  // Times of each key ascend.
  const events = new Map<string, number[]>();

  const recentFor = (key: string, now: number) => {
    const cutoff = now - windowMs;
    return events.get(key)?.filter((at) => at > cutoff) ?? [];
  };

  return {
    /** The seconds until `key` is below `ceiling` again, or null when it is. */
    wait(key: string, ceiling: number, now: number): number | null {
      const recent = recentFor(key, now);
      if (recent.length < ceiling) return null;
      const oldest = recent[0] ?? now;
      return Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    },
    record(now: number, ...keys: string[]) {
      const cutoff = now - windowMs;
      for (const [key, list] of events) {
        const last = list[list.length - 1];
        if (last === undefined || last <= cutoff) events.delete(key);
      }
      for (const key of keys) {
        const recent = recentFor(key, now);
        recent.push(now);
        // Delete first so the key moves to the end of the map's order.
        events.delete(key);
        events.set(key, recent);
      }
      // Keys of a flood of addresses stay bounded: the least recent go.
      for (const key of events.keys()) {
        if (events.size <= maxEntries) break;
        events.delete(key);
      }
    },
    /** How many keys are kept, for tests. */
    size: () => events.size,
  };
}
