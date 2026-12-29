import { closeMatches, fold } from "@hootshelf/core";
import { type Api, unwrap } from "./api.ts";
import { asks } from "./tool.ts";

/** Up to this many, all are named, as a slip in a short name is not "close". */
const fewPeople = 20;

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
  const close =
    items.length > fewPeople
      ? closeMatches(
          name,
          items.map((person) => ({ id: person.name, text: person.name })),
          5,
        )
      : items.map((person) => person.name);
  return {
    ask: asks(
      "unknown_person",
      `Nobody is known as "${name}". Nothing was changed. If the person meant is in knownPeople, call again with that name; to add a new person, call again with newPerson: true.`,
      { knownPeople: close },
    ),
  };
}
