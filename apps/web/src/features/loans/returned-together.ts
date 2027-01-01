import { actionTimes } from "@hootshelf/core";

type Returned = {
  title: string;
  isLent: boolean;
  undo(): Promise<unknown>;
};

/** What the message at the bottom can still take back. */
let offered: Returned[] = [];

/**
 * Adds a return to those that the message at the bottom offers to undo. There
 * is room for one message, and its "Undo" has to hold for all of them.
 */
export function offerTogether(returned: Returned) {
  const all = [...offered, returned];
  offered = all;
  const end = () => {
    if (offered === all) offered = [];
  };
  setTimeout(end, actionTimes.undo);
  return {
    all,
    undo: () => {
      end();
      return Promise.all(all.map(({ undo }) => undo()));
    },
  };
}
