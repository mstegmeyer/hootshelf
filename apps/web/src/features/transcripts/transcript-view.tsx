import { searchStatus } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { Ellipsis } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { useDesktop } from "../../lib/use-desktop";
import type { PlayerBook } from "../audiobooks/tracking";
import { bookQuery } from "../books/queries";
import { LineHits, usePlayHit } from "./line-hits";
import {
  linesQuery,
  transcriptQuery,
  useKeptHits,
  useTranscript,
} from "./queries";
import { ReadAlong } from "./read-along";
import { TranscribeSection } from "./transcribe-section";
import { TranscriptBody } from "./transcript-dialog";
import { useKeepFocus } from "./use-keep-focus";
import { useTranscriber } from "./use-transcriber";

const limit = 100;

/** The audiobook whose search somebody asked for, until its field has the focus. */
let wanted: string | null = null;
const listeners = new Set<() => void>();
const want = (fileId: string | null) => {
  wanted = fileId;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Has the player open the transcript with the cursor in its search field. */
export const askForLineSearch = (fileId: string) => want(fileId);

/** A search that was asked for is not kept for another book. */
export function useDropLineSearch(fileId: string | undefined) {
  useEffect(() => {
    if (fileId && wanted !== fileId) want(null);
  }, [fileId]);
}

/**
 * Whether the player shows the open audiobook's transcript. It closes when the
 * transcript has gone, but not while its removal can be undone or while
 * another one is being made in its place.
 */
export function useTranscriptPanel(
  fileId: string | undefined,
  { desktop }: { desktop: boolean },
) {
  const [isOpen, setIsOpen] = useState(false);
  const { data } = useQuery({
    ...transcriptQuery(fileId ?? ""),
    enabled: fileId !== undefined,
  });
  const { state } = useTranscriber();
  const isTaken =
    state.current?.fileId === fileId ||
    state.waiting.some((waiting) => waiting.fileId === fileId);
  if (isOpen && data && !data.transcript && !isTaken) setIsOpen(false);

  const asked = useSyncExternalStore(subscribe, () => wanted);
  // The bar and the sheet are both there; only the one on show answers.
  const onShow = useDesktop() === desktop;
  const isAsked = onShow && asked === fileId && !!data?.transcript;
  if (isAsked && !isOpen) setIsOpen(true);
  return [isOpen, setIsOpen, isAsked] as const;
}

/**
 * The transcript of the audiobook that is open in the player, with its search
 * on top: the lines that follow the audio, or those found. Without one, what
 * makes one.
 */
export function TranscriptView({
  fileId,
  book,
}: {
  fileId: string;
  book: PlayerBook;
}) {
  const { t } = useTranslation(["transcripts", "reader", "common"]);
  const format = useFormat();
  const { data: state } = useQuery(transcriptQuery(fileId));
  const { data: detail } = useQuery(bookQuery(book.id));
  // Null while its removal can still be undone.
  const transcript = useTranscript(fileId);
  const [isManaging, setIsManaging] = useState(false);
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const search = useQuery(linesQuery(q, limit, { fileId }));
  const keptHits = useKeptHits();
  const hits = keptHits(search.data?.items ?? []);
  const play = usePlayHit();
  const field = useRef<HTMLInputElement>(null);
  const asked = useSyncExternalStore(subscribe, () => wanted);
  if (asked === fileId && isManaging) setIsManaging(false);
  const keepFocus = useKeepFocus();
  const more = useRef<HTMLButtonElement>(null);
  const done = useRef<HTMLButtonElement>(null);
  // At once, so that the button that takes the place is there for the focus.
  const manage = (next: boolean) => {
    flushSync(() => setIsManaging(next));
    (next ? done : more).current?.focus();
  };

  useEffect(() => {
    const timer = setTimeout(() => setQ(text), 300);
    return () => clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    if (asked !== fileId || !field.current?.checkVisibility()) return;
    // A menu that is closing gives the focus back to its button first.
    const timer = setTimeout(() => {
      field.current?.focus();
      want(null);
    });
    return () => clearTimeout(timer);
  });

  const transcribed = {
    fileId,
    title: book.title,
    language: detail?.language ?? null,
  };
  const status = search.error
    ? null
    : searchStatus(
        q,
        search.data && {
          count: hits.length,
          stale: search.isPlaceholderData,
        },
        limit,
      );
  const message = () => {
    switch (status) {
      case "typeMore":
        return t("typeMore");
      case "searching":
        return t("reader:searching");
      case "nothing":
        return t("nothing");
      case "tooMany":
        return t("tooMany", { formatted: format.number(limit) });
      case "found":
        return t("reader:results", {
          count: hits.length,
          formatted: format.number(hits.length),
        });
      case null:
        return "";
    }
  };

  const managing = (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto py-3">
      {transcript && (
        <Button
          ref={done}
          variant="secondary"
          onClick={() => manage(false)}
          className="self-start"
        >
          {t("done")}
        </Button>
      )}
      {detail && (
        <TranscriptBody
          book={transcribed}
          actionsOpen
          onDone={() => manage(false)}
        />
      )}
    </div>
  );
  const lines = transcript && (
    <div className="flex min-h-0 flex-1 flex-col gap-2 pt-2">
      {state && transcript.until !== null && detail && (
        <TranscribeSection file={state} book={transcribed} compact />
      )}
      <div className="flex shrink-0 gap-2">
        <input
          ref={field}
          type="search"
          enterKeyHint="search"
          autoCapitalize="none"
          aria-label={t("searchLine")}
          placeholder={t("searchLine")}
          // Escape empties the field before it closes what is around it.
          data-keeps-escape={text ? "" : undefined}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && text) {
              event.preventDefault();
              event.stopPropagation();
              setText("");
              setQ("");
            }
            // Not from the hits of an earlier search.
            const isAnswered = q === text && !search.isPlaceholderData;
            const [first] = hits;
            if (event.key === "Enter" && isAnswered && first) play(first);
          }}
          className="h-10 min-w-0 flex-1 rounded-lg border border-control bg-surface px-3 text-base text-ink md:text-sm"
        />
        <Button
          ref={more}
          variant="ghost"
          aria-label={t("common:nav.more")}
          onClick={() => manage(true)}
          className="px-2.5"
        >
          <Ellipsis aria-hidden size={18} />
        </Button>
      </div>
      {text ? (
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
          {search.error && (
            <QueryError
              error={search.error}
              onRetry={() => void search.refetch()}
            />
          )}
          {status !== "typeMore" && hits.length > 0 && (
            <LineHits hits={hits} inOneBook />
          )}
          {/* Always there, so a screen reader hears it change. The number of
              hits is only for it: the others see them. */}
          <p
            role="status"
            className={cn(
              "text-ink-muted text-sm",
              (status === "found" || status === null) && "sr-only",
            )}
          >
            {message()}
          </p>
        </div>
      ) : (
        <ReadAlong
          fileId={fileId}
          createdAt={transcript.createdAt}
          className="flex-1"
        />
      )}
    </div>
  );

  // One place in the tree for both, so that "Undo" keeps the focus.
  return (
    <div ref={keepFocus} className="contents">
      {!transcript || isManaging ? managing : lines}
    </div>
  );
}
