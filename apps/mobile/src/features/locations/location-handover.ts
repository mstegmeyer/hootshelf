type Pending = {
  id: string;
  onCreated: (locationId: string) => void;
};

let nextId = 0;
let pending: Pending | null = null;

/**
 * Registers a one-shot callback for a `/location` sheet about to be pushed,
 * replacing any earlier pending request. Returns the token to pass in the
 * route's `request` param so only that sheet can deliver its created id.
 */
export function startLocationRequest(
  onCreated: (locationId: string) => void,
): string {
  nextId += 1;
  const id = String(nextId);
  pending = { id, onCreated };
  return id;
}

/**
 * Delivers the newly created location id if `id` is still the active request,
 * consuming it so it fires at most once. Returns true when delivered.
 */
export function completeLocationRequest(
  id: string | undefined,
  locationId: string,
): boolean {
  if (!id || pending?.id !== id) return false;
  const { onCreated } = pending;
  pending = null;
  onCreated(locationId);
  return true;
}

/** Drops the pending request if it is still the one for `id`. */
export function cancelLocationRequest(id: string | undefined): void {
  if (id && pending?.id === id) pending = null;
}
