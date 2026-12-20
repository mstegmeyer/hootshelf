/** What to do with an item of the import folder, as the server takes it. */
export type Choice =
  | { key: string; action: "new" }
  | { key: string; action: "attach"; bookId: string };

/** The choice a select shows: `new`, `skip` or `attach:<bookId>`. */
export type Option = "new" | "skip" | `attach:${string}`;

type Proposed = {
  key: string;
  proposal: "new" | "attach" | "skip";
  bookId: string | null;
};

/** The server's proposal as the select's value. */
export function proposedOption(item: Proposed): Option {
  if (item.proposal === "attach" && item.bookId) {
    return `attach:${item.bookId}`;
  }
  return item.proposal === "new" ? "new" : "skip";
}

/** The option chosen for each item: the user's, else the proposal. */
export function chosenOption(
  item: Proposed,
  chosen: ReadonlyMap<string, Option>,
): Option {
  return chosen.get(item.key) ?? proposedOption(item);
}

/** The items to send, in their order, skipped ones left out. */
export function choicesOf(
  items: readonly Proposed[],
  chosen: ReadonlyMap<string, Option>,
): Choice[] {
  return items.flatMap((item): Choice[] => {
    const option = chosenOption(item, chosen);
    if (option === "skip") return [];
    if (option === "new") return [{ key: item.key, action: "new" }];
    return [
      {
        key: item.key,
        action: "attach",
        bookId: option.slice("attach:".length),
      },
    ];
  });
}

/** Imports the choices one at a time, so that progress shows and a stop waits only for one. */
export async function runImport<R>(
  choices: readonly Choice[],
  send: (choice: Choice) => Promise<R>,
  onResult: (result: R, done: number) => void,
  stopped: () => boolean,
) {
  let done = 0;
  for (const choice of choices) {
    if (stopped()) return false;
    const result = await send(choice);
    done += 1;
    onResult(result, done);
  }
  return true;
}
