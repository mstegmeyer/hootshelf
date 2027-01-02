import { extraIsbns } from "@hootshelf/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import {
  type ComponentProps,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { ActionButton, ActionReason } from "../../components/ui/action-button";
import { Button } from "../../components/ui/button";
import { useAction } from "../../components/ui/use-action";
import { api, unwrap } from "../../lib/api";
import { invalidate } from "../../lib/query-keys";
import { sessionQuery } from "../../lib/session";
import type { Made } from "../books/add-book-flow";
import { useBookErrorMessage } from "../books/book-form";
import type { BookMatch, Candidate } from "../books/queries";
import type { Staged } from "../uploads/queries";
import { UploadRow } from "../uploads/upload-row";
import {
  cancelUpload,
  giveUploadTo,
  type UploadRun,
  useUploadRuns,
} from "../uploads/upload-runs";
import { AddCard, type CardStart } from "./add-card";
import { madeOfFile, takeBack } from "./take-back";

const candidateOf = (staged: Staged): Candidate | null => {
  if (staged.kind === "ebook") return staged.candidate;
  return {
    ...staged.candidate,
    publisher: null,
    pageCount: null,
    coverUrl: null,
    coverPreviewUrl: staged.coverUrl,
    format: null,
    sources: [],
  };
};

type Card = Omit<ComponentProps<typeof AddCard>, "start" | "own">;

/**
 * The card of a dropped or chosen file: its row while it is sent, then the
 * card that gives it to a book.
 */
export function FileCard({
  runId,
  pick,
  onChoose,
  onNext,
  ...card
}: Card & {
  runId: string;
  /** The book chosen for it in place of what the file says. */
  pick?: CardStart;
  /** To the field, to choose the book there. */
  onChoose: () => void;
  onNext: (runId: string) => void;
}) {
  const { t } = useTranslation(["add", "find", "books", "common"]);
  const queryClient = useQueryClient();
  const errorMessage = useBookErrorMessage();
  const runs = useUploadRuns();
  const run = runs.find(({ id }) => id === runId);
  // The run goes once the file has arrived; the card stays.
  const last = useRef<UploadRun>(run);
  if (run) last.current = run;
  const name = last.current?.name ?? "";
  const staged = last.current?.staged;
  const arrived = last.current?.state === "done";
  const given = last.current?.bookId != null;
  const candidate =
    pick && "candidate" in pick
      ? pick.candidate
      : !pick && staged
        ? candidateOf(staged)
        : null;

  const waits = run?.state === "ready";
  // Given up by its row, or by the question about the book's old file.
  const dropped = !run && !arrived && (given || !staged);
  const mustChoose = waits && !pick && !candidate;
  const leave = useRef({ onChoose, onBack: card.onBack });
  leave.current = { onChoose, onBack: card.onBack };
  useEffect(() => {
    if (dropped) leave.current.onBack();
    else if (mustChoose) leave.current.onChoose();
  }, [dropped, mustChoose]);

  const heading = useRef<HTMLHeadingElement>(null);
  const showsRow = !arrived && (given || !staged);
  useEffect(() => {
    if (showsRow || arrived) heading.current?.focus();
  }, [showsRow, arrived]);

  const isbns = useRef<string[]>(undefined);
  const [made, setMade] = useState<Made>();
  const [undone, setUndone] = useState(false);
  const done = arrived ? last.current : undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once it is there
  useEffect(() => {
    if (!done?.bookId || !done.fileId) return;
    const { bookId, fileId } = done;
    if (isbns.current) {
      void unwrap(
        api.books[":id"].$patch({
          param: { id: bookId },
          json: { isbns: isbns.current },
        }),
      ).then(() => invalidate(queryClient, "bookAdded"));
    }
    if (done.undoable) void madeOfFile(bookId, fileId).then(setMade);
  }, [arrived]);

  const undo = useAction({
    run: async () => {
      if (!made || !done?.bookId) return;
      await takeBack(done.bookId, made);
      await invalidate(queryClient, "bookAdded");
      setUndone(true);
    },
    errorMessage,
  });

  const others = runs.filter(
    (other) =>
      other.id !== runId && other.bookId === null && other.state !== "done",
  );
  const following = others[0];
  const next = following && {
    label: t(others.length > 1 ? "add:file.nextMore" : "add:file.next", {
      name: following.name,
      count: others.length - 1,
    }),
    press: () => onNext(following.id),
  };
  const { data: session } = useQuery(sessionQuery);
  const isAdmin = session?.user.role === "admin";
  const manyEbooks =
    [last.current, ...others].filter((other) => other?.kind === "ebook")
      .length >= 10;
  const hint = isAdmin && manyEbooks && (
    <p className="text-sm">
      <Link to="/settings/import-ebooks" replace>
        {t("add:file.folderHint")}
      </Link>
    </p>
  );

  const attach = useCallback(
    (match: BookMatch) => {
      isbns.current = extraIsbns(match, candidate?.isbn13 ?? null) ?? undefined;
      giveUploadTo(runId, { ...match.book, undo: true });
    },
    [runId, candidate],
  );

  if (arrived && done) {
    return (
      <div className="flex flex-col items-center gap-4 overflow-y-auto p-6 text-center">
        <h2
          ref={heading}
          tabIndex={-1}
          className="font-semibold font-serif text-2xl outline-none"
        >
          {t("add:added.library", { title: done.bookTitle })}
        </h2>
        <div className="flex flex-wrap justify-center gap-2">
          {!undone && (
            <Button
              variant="ghost"
              onClick={() => card.onOpenBook(done.bookId as string)}
            >
              {t("books:add.open")}
            </Button>
          )}
          <Button onClick={next ? next.press : card.onBack}>
            {next ? next.label : t("add:another")}
          </Button>
          {made && (
            <ActionButton
              variant="secondary"
              action={undo}
              words={{
                idle: t("common:action.undo"),
                done: t("common:action.undone"),
              }}
            />
          )}
        </div>
        <ActionReason action={undo} />
        {hint}
      </div>
    );
  }

  if (showsRow) {
    return (
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto p-4">
        <Button
          variant="ghost"
          size="small"
          className="self-start"
          onClick={card.onBack}
        >
          <ArrowLeft aria-hidden size={18} />
          {t("add:back")}
        </Button>
        <h2 ref={heading} tabIndex={-1} className="sr-only">
          {name}
        </h2>
        {run && (
          <ul className="rounded-xl border border-border bg-surface">
            <UploadRow run={run} />
          </ul>
        )}
        {hint}
      </div>
    );
  }

  const start: CardStart | undefined =
    pick ?? (candidate ? { candidate } : undefined);
  if (!staged || !start) return null;
  return (
    <>
      <AddCard
        {...card}
        start={{
          ...start,
          upload: {
            staged,
            name,
            next,
            attach,
            another: onChoose,
            sent: () => cancelUpload(runId),
          },
        }}
      />
      {hint && <div className="px-4 pb-2">{hint}</div>}
    </>
  );
}
