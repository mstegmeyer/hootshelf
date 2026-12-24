import { type HighlightColour, markPlace, sortMarks } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent } from "../../components/ui/dialog";
import { useToast } from "../../components/ui/toast";
import { useFormat } from "../../lib/format";
import { sessionQuery } from "../../lib/session";
import type { BookDetail } from "../books/queries";
import { MemberAvatar } from "../reading/member-avatar";
import type { Mark } from "./marks";
import { marksQuery, sharedHighlightsQuery } from "./queries";
import { Passage } from "./tint";
import { useMarkActions } from "./use-mark-actions";

type Entry = {
  id: string;
  colour: HighlightColour;
  passage: string;
  chapter: string | null;
  note: string | null;
  action?: ReactNode;
};

type Person = { id: string; name: string; own: boolean; entries: Entry[] };

function Entries({ entries }: { entries: Entry[] }) {
  return (
    <ul className="flex flex-col">
      {entries.map((entry) => (
        <li
          key={entry.id}
          className="flex flex-col items-start gap-1 border-border border-b py-3 first:pt-0"
        >
          {entry.chapter && (
            <span className="text-ink-muted text-xs">{entry.chapter}</span>
          )}
          <p className="text-sm leading-5">
            <Passage colour={entry.colour}>{entry.passage}</Passage>
          </p>
          {entry.note && (
            <p className="whitespace-pre-line text-sm">{entry.note}</p>
          )}
          {entry.action}
        </li>
      ))}
    </ul>
  );
}

/**
 * Who shares highlights in this book, and how many; the passages only on
 * "Show", so that nothing gives away the plot.
 */
export function SharedHighlightsCard({ book }: { book: BookDetail }) {
  const { t } = useTranslation("marks");
  const format = useFormat();
  const toast = useToast();
  const { data: session } = useQuery(sessionQuery);
  const { data: others = [] } = useQuery(sharedHighlightsQuery(book.id));
  const { data: marks = [] } = useQuery(marksQuery(book.id));
  const actions = useMarkActions(() => {});
  const [shown, setShown] = useState<string | null>(null);

  const stopSharing = (mark: Mark) => {
    void actions.share(mark, false);
    toast({
      message: t("sharingStopped"),
      actions: [
        { label: t("undo"), onClick: () => void actions.share(mark, true) },
      ],
    });
  };

  const people = new Map<string, Person>();
  for (const { userId, userName, ...entry } of others) {
    const person = people.get(userId) ?? {
      id: userId,
      name: userName,
      own: false,
      entries: [],
    };
    person.entries.push(entry);
    people.set(userId, person);
  }
  const { found, earlier } = sortMarks(marks.filter((mark) => mark.shared));
  const own = [...found, ...earlier].flatMap((mark): Entry[] => {
    const place = markPlace(mark);
    if (place?.format !== "epub" || !mark.colour) return [];
    return [
      {
        id: mark.id,
        colour: mark.colour,
        passage: place.text.highlight,
        chapter: place.title ?? null,
        note: mark.note,
        action: (
          <Button
            variant="ghost"
            className="-ml-3 text-accent"
            onClick={() => stopSharing(mark)}
          >
            {t("stopSharing")}
          </Button>
        ),
      },
    ];
  });
  const rows = [
    ...people.values(),
    ...(own.length > 0
      ? [{ id: "you", name: t("you"), own: true, entries: own }]
      : []),
  ];
  const open = rows.find((person) => person.id === shown);
  if (rows.length === 0) return null;

  return (
    <section
      aria-labelledby="shared-highlights-title"
      className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 md:p-5"
    >
      <h2
        id="shared-highlights-title"
        className="font-semibold text-ink-muted text-xs uppercase leading-[18px] tracking-[0.06em] md:leading-4"
      >
        {t("sharedHighlights")}
      </h2>
      <ul className="flex flex-col gap-2">
        {rows.map((person) => (
          <li key={person.id} className="flex items-center gap-3">
            <MemberAvatar
              name={
                person.own ? (session?.user.name ?? person.name) : person.name
              }
              own={person.own}
            />
            <span className="min-w-0 flex-1 font-semibold text-sm">
              {t("sharedBy", {
                name: person.name,
                count: person.entries.length,
                formatted: format.number(person.entries.length),
              })}
            </span>
            <Button
              variant="ghost"
              className="text-accent"
              onClick={() => setShown(person.id)}
            >
              {t("show")}
            </Button>
          </li>
        ))}
      </ul>
      <Dialog
        open={Boolean(open)}
        onOpenChange={(open) => !open && setShown(null)}
      >
        {open && (
          <DialogContent
            title={
              open.own
                ? t("yourShared")
                : t("highlightsOf", { name: open.name })
            }
            layout="sheet"
          >
            <Entries entries={open.entries} />
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}
