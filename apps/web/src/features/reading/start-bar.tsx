import { todayIso } from "@hootshelf/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { type CSSProperties, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useErrorMessage } from "../../lib/use-error-message";
import { myReadingQuery, refreshReading } from "./queries";
import { lookingKey, lookingState, offersToStart } from "./tracking";

// The player shows the bar twice, so closing one must reach the other.
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Whether the start bar shows for a book, and what closing it does. */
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

/** Says that a book opened without a read-through logs nothing, and offers to start one. */
export function StartBar({
  bookId,
  label,
  dismissLabel,
  className,
  style,
}: {
  bookId: string;
  label: string;
  /** Closing the bar is remembered as "Just looking". */
  dismissLabel: string;
  className?: string;
  style?: CSSProperties;
}) {
  const { t } = useTranslation("reading");
  const { shown, dismiss } = useStartOffer(bookId);
  const start = useStartReading(bookId);
  if (!shown) return null;
  return (
    <div
      className={cn(
        "flex shrink-0 flex-wrap items-center justify-end gap-x-3 px-4 py-1",
        className,
      )}
      style={style}
    >
      {/* The text breaks before the buttons drop below it, which they do
          only where even 6rem of text has no room beside them. */}
      <p className="min-w-0 flex-[1_1_6rem] text-sm">{t("notLogging")}</p>
      <div className="flex items-center gap-1">
        <Button
          className="h-9"
          disabled={start.isPending}
          onClick={() => start.mutate()}
        >
          {label}
        </Button>
        <button
          type="button"
          onClick={dismiss}
          aria-label={dismissLabel}
          title={dismissLabel}
          className="flex size-9 cursor-pointer items-center justify-center rounded-lg transition-opacity hover:opacity-75"
        >
          <X aria-hidden size={20} />
        </button>
      </div>
    </div>
  );
}
