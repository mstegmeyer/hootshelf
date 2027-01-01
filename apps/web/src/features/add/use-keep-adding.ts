import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Made } from "../books/add-book-flow";
import type { Ownership } from "../books/ownership";

export type Result = {
  bookId: string;
  title: string;
  made: Made;
  message: string;
  /** What of it went wrong, such as its cover. */
  problem?: string;
};

/** What the next book starts with. */
export type Carried = Pick<Ownership, "kind" | "locationId" | "person">;

export type Adding = {
  /** The same book is not sent twice at a time. */
  key: string;
  title: string;
  authors: string[];
  coverId: string;
  imageUrl: string | null;
  /** Where it goes, such as "On Big shelf". */
  where: string;
  send: () => Promise<Result>;
  /** Says it at the bottom of the screen, once the window is closed. */
  tell: (done: Result) => void;
  refuse: (error: Error) => void;
  takeBack: (done: Result) => Promise<"gone" | "kept">;
  errorMessage: (error: Error) => string;
};

export type Entry = Adding & {
  id: number;
  state: "sending" | "added" | "failed";
  result?: Result;
  reason?: string;
};

/** "Keep adding" and what was added with it, as long as the window is open. */
export function useKeepAdding(isOpen: boolean) {
  const { t } = useTranslation("common");
  const [on, setOn] = useState(false);
  const [carried, setCarried] = useState<Carried>();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [said, setSaid] = useState("");
  // Answers come after renders: they are matched against what is here by then.
  const current = useRef<Entry[]>([]);
  const lastId = useRef(0);
  const shown = useRef(isOpen);
  shown.current = isOpen;

  const change = useCallback((next: (entries: Entry[]) => Entry[]) => {
    current.current = next(current.current);
    setEntries(current.current);
  }, []);
  const put = (id: number, patch: Partial<Entry>) =>
    change((all) =>
      all.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)),
    );
  const here = (id: number) =>
    shown.current && current.current.some((entry) => entry.id === id);

  const send = (id: number, adding: Adding) =>
    adding.send().then(
      (result) => {
        if (!here(id)) return adding.tell(result);
        put(id, { state: "added", result });
        setSaid(result.message);
      },
      (error: Error) => {
        if (!here(id)) return adding.refuse(error);
        const reason = adding.errorMessage(error);
        put(id, { state: "failed", reason });
        setSaid(`${adding.title}: ${reason}`);
      },
    );

  return {
    on,
    setOn,
    carried: on ? carried : undefined,
    entries,
    said,
    add(adding: Adding, carry: Carried) {
      setCarried(carry);
      const same = current.current.filter((entry) => entry.key === adding.key);
      if (same.some((entry) => entry.state === "sending")) return;
      const id = ++lastId.current;
      change((all) => [
        { ...adding, id, state: "sending" },
        // A refused one is tried again with what was chosen now.
        ...all.filter(
          (entry) => !(same.includes(entry) && entry.state === "failed"),
        ),
      ]);
      void send(id, adding);
    },
    retry(entry: Entry) {
      put(entry.id, { state: "sending", reason: undefined });
      setSaid("");
      void send(entry.id, entry);
    },
    remove(entry: Entry) {
      change((all) => all.filter(({ id }) => id !== entry.id));
      setSaid(
        t("action.about", { word: t("action.undone"), about: entry.title }),
      );
    },
    reset: useCallback(() => {
      setOn(false);
      setCarried(undefined);
      setSaid("");
      change(() => []);
    }, [change]),
  };
}

export type KeepAdding = ReturnType<typeof useKeepAdding>;
