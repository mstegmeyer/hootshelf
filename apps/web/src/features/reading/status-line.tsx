import { actionTimes, fromIsoDate } from "@hootshelf/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { DateChip } from "../../components/ui/date-chip";
import { FormError } from "../../components/ui/field";
import { Ring } from "../../components/ui/ring";
import { api, unwrap } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { useErrorMessage } from "../../lib/use-error-message";
import { useToday } from "../../lib/use-today";
import { refreshReading } from "./queries";
import type { BookStatus } from "./use-book-status";

/** What the status says about itself, and "Undo" for a moment after a change. */
export function StatusLine({
  bookId,
  status: { shown, undo, button },
}: {
  bookId: string;
  status: BookStatus;
}) {
  const { t } = useTranslation("reading");
  const format = useFormat();
  const today = useToday();
  let line: ReactNode = null;
  if (shown?.status === "want") {
    line = t("book.wantSince", { date: format.date(shown.createdAt) });
  } else if (shown?.status === "abandoned" && shown.endedOn) {
    line =
      shown.endedOn === today
        ? t("book.stoppedToday")
        : t("book.stoppedOn", {
            date: format.date(fromIsoDate(shown.endedOn)),
          });
  } else if (shown?.status === "reading") {
    line = (
      // Another read-through has another start, with nothing typed for it.
      <StartDay key={shown.id} bookId={bookId} startedOn={shown.startedOn} />
    );
  }
  if (!line && !undo) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[15px] leading-5">
      {line}
      {undo && <Undo key={undo.key} undo={undo} next={button} />}
    </div>
  );
}

function Undo({
  undo: { isPending, run, end },
  next,
}: {
  undo: NonNullable<BookStatus["undo"]>;
  /** Takes the focus when this goes with it. */
  next: BookStatus["button"];
}) {
  const { t } = useTranslation(["common", "reading"]);
  const ref = useRef<HTMLButtonElement>(null);
  const latest = useRef(end);
  latest.current = end;
  useEffect(() => {
    const timer = setTimeout(() => latest.current(), actionTimes.undo);
    return () => {
      clearTimeout(timer);
    };
  }, []);
  // Before it is taken from the page, which would leave the focus nowhere.
  useLayoutEffect(() => {
    const own = ref.current;
    return () => {
      if (document.activeElement === own) next.current?.focus();
    };
  }, [next]);
  return (
    <Button
      ref={ref}
      variant="glass"
      size="small"
      pending={isPending}
      onClick={run}
      aria-label={t("action.about", {
        word: t("action.undo"),
        about: t("reading:book.status"),
      })}
    >
      <Ring phase="undo" ms={actionTimes.undo} />
      {t("action.undo")}
    </Button>
  );
}

/** "Since 3 November", which is changed by pressing it. */
function StartDay({
  bookId,
  startedOn,
}: {
  bookId: string;
  startedOn: string | null;
}) {
  const { t } = useTranslation("reading");
  const format = useFormat();
  const today = useToday();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const save = useMutation({
    // One after another, so that the last choice is the one that stays.
    scope: { id: `start-day-${bookId}` },
    mutationFn: (date: string | null) =>
      unwrap(
        api.reading.books[":bookId"]["start-date"].$put({
          param: { bookId },
          json: { date },
        }),
      ),
    onSuccess: () => refreshReading(queryClient),
  });
  const day = save.isPending ? save.variables : startedOn;
  const label = !day
    ? t("book.startedUndated")
    : day === today
      ? t("book.sinceToday")
      : t("book.sinceDay", { date: format.date(fromIsoDate(day)) });
  return (
    <>
      <DateChip value={day} label={label} unknown save={save.mutate} />
      <FormError>{save.error ? errorMessage(save.error) : undefined}</FormError>
    </>
  );
}
