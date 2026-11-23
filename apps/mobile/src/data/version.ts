let version = 0;
const listeners = new Set<() => void>();

/** A number that grows whenever the local data changes. */
export const getVersion = () => version;

/** Calls `listener` after every change of the local data; returns the unsubscribe. */
export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Tells subscribers that the local data changed. Call it after committing. */
export function dataChanged() {
  version++;
  for (const listener of listeners) listener();
}
