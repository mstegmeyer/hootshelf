import { todayIso } from "@hootshelf/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useSyncExternalStore } from "react";
import { Button } from "../../components/ui/button";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useErrorMessage } from "../../lib/use-error-message";
import type { ReaderPalette } from "../reader/settings";
import { myReadingQuery, refreshReading } from "./queries";
import { lookingKey, lookingState, offersToStart } from "./tracking";

// The player shows the bar twice, so answering one must reach the other.
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Whether the start bar shows for a book, and how to answer it with no. */
export function useStartOffer(bookId: string | undefined) {
  const { data } = useQuery({
    ...myReadingQuery(bookId ?? ""),
    enabled: Boolean(bookId),
  });
  const looking = useSyncExternalStore(subscribe, () =>
    bookId ? localStorage.getItem(lookingKey(bookId)) : null,
  );
  return {
    shown: Boolean(bookId && data && offersToStart(data.current, looking)),
    dismiss: () => {
      if (!bookId || !data) return;
      localStorage.setItem(lookingKey(bookId), lookingState(data.current));
      for (const listener of listeners) listener();
    },
  };
}

export function useStartReading(bookId: string) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  return useMutation({
    mutationFn: async () => {
      await unwrap(
        api.reading.books[":bookId"].$put({
          param: { bookId },
          json: { status: "reading", date: todayIso() },
        }),
      );
      await refreshReading(queryClient);
    },
    onError: (error) => toast({ message: errorMessage(error) }),
  });
}

/** Asks whether a book opened without a read-through is being read, which would start one. */
export function StartBar({
  bookId,
  question,
  confirmLabel,
  dismissLabel,
  palette,
  className,
}: {
  bookId: string;
  question: string;
  confirmLabel: string;
  /** This answer is remembered. */
  dismissLabel: string;
  /** The reader's theme; elsewhere the card has the app's colours. */
  palette?: ReaderPalette;
  className?: string;
}) {
  const questionId = useId();
  const { shown, dismiss } = useStartOffer(bookId);
  const start = useStartReading(bookId);
  if (!shown) return null;
  // The longer answer gets the wider button, so that neither wraps while both fit.
  const answer = "h-auto min-h-10 flex-auto text-center hover:opacity-90";
  return (
    <fieldset
      aria-labelledby={questionId}
      className={cn(
        "mx-auto flex w-full max-w-[26rem] shrink-0 flex-col gap-2 rounded-2xl border border-border bg-surface p-3 shadow-lg",
        className,
      )}
      style={
        palette && {
          backgroundColor: palette.surface,
          borderColor: palette.border,
          color: palette.ink,
        }
      }
    >
      <p id={questionId} className="text-center font-semibold text-sm">
        {question}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          className={cn(answer, palette && "border")}
          style={
            palette && {
              backgroundColor: palette.surface,
              borderColor: palette.border,
              color: palette.ink,
            }
          }
          onClick={dismiss}
        >
          {dismissLabel}
        </Button>
        <Button
          className={answer}
          style={
            palette && {
              backgroundColor: palette.accent,
              color: palette.page,
            }
          }
          pending={start.isPending}
          onClick={() => start.mutate()}
        >
          {confirmLabel}
        </Button>
      </div>
    </fieldset>
  );
}
