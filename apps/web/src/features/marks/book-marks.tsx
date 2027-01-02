import {
  type MarkFilter,
  markLeadMs,
  markList,
  marksMarkdown,
} from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { Button } from "../../components/ui/button";
import { Segmented } from "../../components/ui/segmented";
import { useToast } from "../../components/ui/toast";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { sessionQuery } from "../../lib/session";
import { useErrorMessage } from "../../lib/use-error-message";
import { usePlayer } from "../audiobooks/player";
import { audiobookOf } from "../audiobooks/queries";
import { type BookDetail, bookQuery } from "../books/queries";
import { readableEpubOf } from "../reader/queries";
import { MemberAvatar } from "../reading/member-avatar";
import { saveText } from "./export";
import { MarkRow } from "./mark-list";
import type { Mark } from "./marks";
import {
  marksQuery,
  type SharedHighlight,
  sharedHighlightsQuery,
} from "./queries";
import { Passage } from "./tint";
import { useMarkActions } from "./use-mark-actions";

const me = "me";

type Sharer = { id: string; name: string; count: number };

const sharersOf = (shared: readonly SharedHighlight[]) => {
  const people = new Map<string, Sharer>();
  for (const { userId: id, userName: name } of shared) {
    people.set(id, { id, name, count: (people.get(id)?.count ?? 0) + 1 });
  }
  return [...people.values()];
};

/**
 * Your highlights and bookmarks in this book and what others share of theirs,
 * in one list; nothing while there is neither.
 */
export function BookMarks({ bookId }: { bookId: string }) {
  const { data: book } = useQuery(bookQuery(bookId));
  const { data: marks } = useQuery(marksQuery(bookId));
  const shared = useQuery(sharedHighlightsQuery(bookId));
  // Together, so that the faces do not push the list down.
  if (!book || !marks || (!shared.data && !shared.isError)) return null;
  return (
    <List
      key={bookId}
      book={book}
      marks={marks}
      shared={shared.data ?? []}
      failure={
        shared.data || !shared.error
          ? null
          : { error: shared.error, retry: () => void shared.refetch() }
      }
    />
  );
}

function List({
  book,
  marks,
  shared,
  failure,
}: {
  book: BookDetail;
  marks: Mark[];
  shared: SharedHighlight[];
  /** Why what others share could not be loaded. */
  failure: { error: Error; retry: () => void } | null;
}) {
  const { t } = useTranslation("marks");
  const format = useFormat();
  const toast = useToast();
  const navigate = useNavigate();
  const player = usePlayer();
  const errorMessage = useErrorMessage();
  const { data: session } = useQuery(sessionQuery);
  const actions = useMarkActions(() => {});
  /** Null until a face is pressed. */
  const [picked, setPicked] = useState<readonly string[] | null>(null);
  const [chosenKind, setKind] = useState<MarkFilter["kind"]>("all");

  const sharers = sharersOf(shared);
  // Others' passages tell the plot, so they wait for a press on their face.
  const who = picked ?? (marks.length > 0 ? [me] : []);
  const own = who.includes(me) ? marks : [];
  const highlighted =
    own.some((mark) => mark.kind === "highlight") ||
    shared.some((entry) => who.includes(entry.userId));
  const both = highlighted && own.some((mark) => mark.kind !== "highlight");
  const list = markList(marks, shared, {
    who,
    kind: both ? chosenKind : "all",
  });
  const firstEarlier = list.find(({ earlier }) => earlier)?.entry.id;
  if (marks.length === 0 && shared.length === 0 && !failure) return null;

  const epub = readableEpubOf(book);
  const audio = audiobookOf(book);
  const gone = marks.filter(
    (mark) => !book.files.some((file) => file.format === mark.format),
  );
  const markdown = marksMarkdown({
    title: book.title,
    authors: book.authors,
    pageCount: book.pageCount,
    marks,
    labels: {
      earlier: t("earlier"),
      page: (page) => t("page", { page }),
      colours: {
        yellow: t("yellow"),
        green: t("green"),
        blue: t("blue"),
        pink: t("pink"),
      },
    },
  });

  const jumpTo = (mark: Mark) => {
    if (mark.format === "epub" && epub) {
      return () =>
        void navigate({
          to: "/read/$fileId",
          params: { fileId: epub.id },
          search: { mark: mark.id },
        });
    }
    const at = mark.time;
    if (mark.format === "audio" && audio && at !== null) {
      // `openAt` drops the jump if another audiobook was opened meanwhile.
      return () =>
        void player
          .openAt(book, audio.id, at, markLeadMs)
          .catch((error: Error) => toast({ message: errorMessage(error) }));
    }
  };

  const share = (mark: Mark, isShared: boolean) => {
    void actions.share(mark, isShared);
    if (isShared) return;
    toast({
      message: t("sharingStopped"),
      actions: [
        { label: t("undo"), onClick: () => void actions.share(mark, true) },
      ],
    });
  };

  const face = ({ id, name, count }: Sharer) => {
    const chosen = who.includes(id);
    return (
      <button
        key={id}
        type="button"
        aria-pressed={chosen}
        onClick={() =>
          setPicked(chosen ? who.filter((other) => other !== id) : [...who, id])
        }
        className={cn(
          "flex min-h-11 cursor-pointer items-center gap-2 rounded-full border py-1 pr-3.5 pl-1.5 text-sm",
          chosen ? "border-accent bg-accent-tint" : "border-control",
        )}
      >
        <MemberAvatar
          name={id === me ? (session?.user.name ?? name) : name}
          own={id === me}
        />
        {chosen || id === me
          ? name
          : t("sharedCount", { name, count, formatted: format.number(count) })}
      </button>
    );
  };

  return (
    <section
      data-mark-list
      aria-labelledby="marks-title"
      className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 md:p-5"
    >
      <h2
        id="marks-title"
        tabIndex={-1}
        // Only while the list stays without your own marks.
        data-mark-heading={shared.length > 0 || failure ? true : undefined}
        className="font-semibold text-ink-muted text-xs uppercase leading-[18px] tracking-[0.06em] md:leading-4"
      >
        {t("listTitle")}
      </h2>
      {sharers.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {marks.length > 0 &&
            face({ id: me, name: t("you"), count: marks.length })}
          {sharers.map(face)}
        </div>
      )}
      {failure && (
        <QueryError
          error={failure.error}
          onRetry={failure.retry}
          className="py-4"
        />
      )}
      {marks.length === 0 && shared.length > 0 && (
        <p className="text-ink-muted text-sm">{t("emptyBoth")}</p>
      )}
      {both && (
        <Segmented
          kind="switch"
          label={t("listTitle")}
          items={[
            { value: "all", label: t("all") },
            { value: "highlights", label: t("highlights") },
            { value: "bookmarks", label: t("bookmarks") },
          ]}
          value={chosenKind}
          onChange={setKind}
          className="flex"
          itemClassName="flex-1"
        />
      )}
      {gone.some((mark) => mark.format !== "audio") && (
        <p className="text-ink-muted text-sm">{t("noEbook")}</p>
      )}
      {gone.some((mark) => mark.format === "audio") && (
        <p className="text-ink-muted text-sm">{t("noAudiobook")}</p>
      )}
      {list.length > 0 && (
        <ul className="-mx-2 flex flex-col divide-y divide-border">
          {list.flatMap((item) => {
            const row =
              item.who === me ? (
                <MarkRow
                  key={item.entry.id}
                  mark={item.entry as Mark}
                  pageCount={book.pageCount}
                  onJump={jumpTo}
                  onColour={(mark) => void actions.recolour(mark)}
                  onShare={share}
                  onSaveNote={actions.saveNote}
                  onRemove={actions.remove}
                />
              ) : (
                <SharedRow
                  key={item.entry.id}
                  entry={item.entry as SharedHighlight}
                />
              );
            return item.entry.id === firstEarlier
              ? [
                  <li key="earlier" className="flex flex-col gap-1 px-2 py-2">
                    <h3 className="font-semibold text-sm">{t("earlier")}</h3>
                    <p className="text-ink-muted text-sm">{t("earlierText")}</p>
                  </li>,
                  row,
                ]
              : [row];
          })}
        </ul>
      )}
      {markdown !== null && (
        <Button
          variant="ghost"
          className="self-start px-2 text-accent"
          onClick={() =>
            saveText(t("exportName", { title: book.title }), markdown)
          }
        >
          <Download aria-hidden size={16} />
          {t("exportMarkdown")}
        </Button>
      )}
    </section>
  );
}

function SharedRow({ entry }: { entry: SharedHighlight }) {
  const { t } = useTranslation("marks");
  return (
    <li className="flex flex-col gap-1 px-2 py-2.5">
      <p className="text-sm leading-5">
        <Passage colour={entry.colour}>{entry.passage}</Passage>
      </p>
      {entry.note && (
        <p className="whitespace-pre-line font-semibold text-sm">
          {entry.note}
        </p>
      )}
      <span className="text-ink-muted text-xs">
        {[t("byName", { name: entry.userName }), entry.chapter]
          .filter(Boolean)
          .join(" · ")}
      </span>
    </li>
  );
}
