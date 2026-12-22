const last = new Map<string, Promise<void>>();

/** Runs `work` once everything asked for earlier under the same `key` is done. */
export async function inTurn<T>(key: string, work: () => Promise<T>) {
  const turn = (last.get(key) ?? Promise.resolve()).then(work);
  const done = turn.then(
    () => {},
    () => {},
  );
  last.set(key, done);
  try {
    return await turn;
  } finally {
    if (last.get(key) === done) last.delete(key);
  }
}
