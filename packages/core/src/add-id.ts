// Not in a card, which may be closed while its request is on the way.
const ids = new Map<string, string>();

/**
 * Sends an add with an id that stays the same for the same choices until it
 * has succeeded: after a lost answer the server then adds nothing twice.
 */
export async function withAddId<T>(
  choices: unknown,
  makeId: () => string,
  send: (id: string) => Promise<T>,
): Promise<T> {
  const key = JSON.stringify(choices);
  const id = ids.get(key) ?? makeId();
  ids.set(key, id);
  const result = await send(id);
  ids.delete(key);
  return result;
}
