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

type HeldName = { root: string; path: string };
const held = new Set<HeldName>();

/**
 * Until the returned function is called, `path` is taken for every other book
 * and no folder it leads through is removed.
 */
export function holdName(root: string, path: string) {
  const name = { root, path };
  held.add(name);
  return () => {
    held.delete(name);
  };
}

export const heldNames = (root: string) =>
  [...held].filter((name) => name.root === root).map(({ path }) => path);
