import { fold } from "@hootshelf/core";
import { type Api, unwrap } from "./api.ts";
import { asks } from "./tool.ts";

/** For a note: `newPerson` was sent for someone who is known. */
export const knownAlready = (name: string) =>
  `${JSON.stringify(name)} was known already; nobody was added.`;

/**
 * The person of this name, ignoring case and accents. An unknown name is asked
 * about first, so that a slip of the pen adds nobody.
 */
export async function findPerson(
  api: Api,
  name: string,
  newPerson: boolean | undefined,
): Promise<{ contact: { id: string } | { name: string } } | { ask: object }> {
  const { items } = await unwrap(api.contacts.$get());
  const found = items.find((person) => fold(person.name) === fold(name));
  if (found) return { contact: { id: found.id } };
  if (newPerson) return { contact: { name } };
  return {
    ask: asks(
      "unknown_person",
      `Nobody is known as ${JSON.stringify(name)}. Nothing was changed. If the person meant is in knownPeople, call again with that name; to add a new person, call again with newPerson: true.`,
      { knownPeople: items.map((person) => person.name) },
    ),
  };
}
