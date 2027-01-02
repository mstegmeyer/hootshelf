import { addOnce, bookKey, isAdding } from "../add/adding.ts";
import type { Added } from "../add/take-back.ts";
import type { BookMatch, Candidate } from "../books/add-book-flow.ts";
import {
  dropsByItself,
  editionOf,
  holdings,
  isYours,
  type PileEntry,
} from "./pile-rules.ts";

// Putting the pile on the shelf, apart from the screen, which may be left while
// it runs.

let session = 0;

/** Nothing more is sent for the person who was signed in until now. */
export function stopShelving() {
  session += 1;
}

/** Only the person can tell which book it is, and has not. */
export class AskEdition extends Error {
  constructor() {
    super("edition");
  }
}

/** The household has a book that was not kept as one more of it. */
export class AlreadyYours extends Error {
  constructor() {
    super("yours");
  }
}

/**
 * Sends one book after the other. One leaves the pile once the server has it,
 * also where it had it before: `send` answers null then.
 */
export async function shelve(
  entries: PileEntry[],
  send: (entry: PileEntry) => Promise<Added | null>,
  left: (seq: number) => void,
  /** Whether it is still to be added, asked when it is its turn. */
  listed: (entry: PileEntry) => boolean = () => true,
) {
  const own = session;
  const added: Added[] = [];
  const failed: { seq: number; error: Error }[] = [];
  let already = 0;
  for (const entry of entries) {
    if (own !== session) break;
    if (!listed(entry)) continue;
    try {
      const made = await send(entry);
      if (own !== session) break;
      if (made) added.push(made);
      else already += 1;
      left(entry.seq);
    } catch (error) {
      failed.push({ seq: entry.seq, error: error as Error });
    }
  }
  return { added, already, failed };
}

/**
 * Adds one entry of the pile, unless the household has it: after a lost answer
 * the next lookup says so, and it is not added again.
 */
export async function sendEntry(
  entry: PileEntry,
  {
    lookup,
    add,
    copied,
    mark,
  }: {
    lookup: (isbn13: string) => Promise<Candidate>;
    add: (candidate: Candidate, match: BookMatch | null) => Promise<Added>;
    /** Resolves once the phone's copy has what was added. */
    copied: () => Promise<unknown>;
    /** Keeps how often the household had it, in case the answer is lost. */
    mark?: (seq: number, had: number) => void;
  },
): Promise<Added | null> {
  const candidate = entry.candidate ?? (await lookup(entry.isbn13));
  const { match } = editionOf(candidate, entry.chosen);
  if (match === undefined) throw new AskEdition();
  if (isYours(match, entry.destination)) {
    if (dropsByItself(match, entry.destination)) return null;
    throw new AlreadyYours();
  }
  const key = bookKey(candidate);
  const send = () => {
    mark?.(entry.seq, holdings(match, entry.destination));
    return add(candidate, match);
  };
  if (!isAdding(key)) return addOnce(key, send, copied);
  // The card is sending it: it is not this run's to add or to take back.
  await addOnce(key, send, copied);
  return null;
}

/** Takes the books of a run back, one by one; how many stayed. */
export async function undoPile(
  added: Added[],
  takeOne: (added: Added) => Promise<"gone" | "kept">,
) {
  let stayed = 0;
  for (const each of added) {
    const done = await takeOne(each).catch(() => "kept" as const);
    if (done === "kept") stayed += 1;
  }
  return stayed;
}

export type Answer<T> = { looking: true } | { found: T } | { error: Error };

/** Looks ISBNs up beside the scanning, two at a time. */
export function createLookups<T>(
  look: (isbn13: string) => Promise<T>,
  changed: () => void = () => {},
  limit = 2,
) {
  let answers = new Map<string, Answer<T>>();
  const waiting: { key: string; isbn13: string }[] = [];
  let running = 0;

  const next = () => {
    if (running >= limit) return;
    const asked = waiting.shift();
    if (!asked) return;
    running += 1;
    const into = answers;
    const answer = (value: Answer<T>) => {
      running -= 1;
      // Forgotten or asked anew meanwhile: this answer is for nobody.
      if (into === answers && into.has(asked.key)) {
        into.set(asked.key, value);
        changed();
      }
      next();
    };
    look(asked.isbn13).then(
      (found) => answer({ found }),
      (error: Error) => answer({ error }),
    );
    next();
  };

  return {
    get: (key: string) => answers.get(key),
    all: () => new Map(answers),
    ask(key: string, isbn13: string) {
      if (answers.has(key)) return;
      answers.set(key, { looking: true });
      waiting.push({ key, isbn13 });
      next();
      changed();
    },
    /** Forgets the failed answers, to ask again; `final` ones stay. */
    retry(final: (error: Error) => boolean) {
      let forgot = false;
      for (const [key, answer] of answers) {
        if ("error" in answer && !final(answer.error)) {
          answers.delete(key);
          forgot = true;
        }
      }
      if (forgot) changed();
    },
    forget(key: string) {
      answers.delete(key);
      changed();
    },
    clear() {
      answers = new Map();
      waiting.length = 0;
      changed();
    },
  };
}
