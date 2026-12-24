import { type HighlightColour, markPlace, sortMarks } from "@hootshelf/core";
import { useTranslation } from "react-i18next";
import { listSharedHighlights, type Mark } from "../../data/marks.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useSession } from "../session/session.ts";
import { useSyncState } from "../sync/refresh.ts";
import { useMarks } from "./use-marks.ts";

export type SharedEntry = {
  id: string;
  colour: HighlightColour;
  passage: string;
  chapter: string | null;
  note: string | null;
  /** The person's own, to stop sharing it. */
  mark?: Mark;
};

export type Sharer = {
  id: string;
  /** What the row says: the name, or "You". */
  label: string;
  /** For the avatar. */
  name: string;
  entries: SharedEntry[];
};

/** Who shares highlights in a book, the person last. */
export function useSharers(bookId: string): Sharer[] {
  const { t } = useTranslation("marks");
  const offered = useSyncState().highlights;
  const others = useLocalData((db) => listSharedHighlights(db, bookId));
  const marks = useMarks(bookId);
  const user = useSession().user;
  if (!offered) return [];

  const people = new Map<string, Sharer>();
  for (const { userId, userName, ...entry } of others) {
    const person = people.get(userId) ?? {
      id: userId,
      label: userName,
      name: userName,
      entries: [],
    };
    person.entries.push(entry as SharedEntry);
    people.set(userId, person);
  }
  const { found, earlier } = sortMarks(marks.filter((mark) => mark.shared));
  const own = [...found, ...earlier].flatMap((mark): SharedEntry[] => {
    const place = markPlace(mark);
    if (place?.format !== "epub" || !mark.colour) return [];
    return [
      {
        id: mark.id,
        colour: mark.colour,
        passage: place.text.highlight,
        chapter: place.title ?? null,
        note: mark.note,
        mark,
      },
    ];
  });
  return [
    ...people.values(),
    ...(own.length > 0 && user
      ? [{ id: user.id, label: t("you"), name: user.name, entries: own }]
      : []),
  ];
}
