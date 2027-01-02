import {
  goalMeaning,
  maxGoalBooks,
  maxGoalPages,
  steppedGoal,
  suggestedGoal,
  todayIso,
} from "@hootshelf/core";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { Minus, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { ActionButton, ActionReason } from "../../components/ui/action-button";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from "../../components/ui/dialog";
import { FormError } from "../../components/ui/field";
import { useAction } from "../../components/ui/use-action";
import { api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { useHeld } from "../../lib/held";
import { invalidate } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import { lateIn } from "../books/book-page-loading";

type Amounts = { books: number; pages: number };
type Targets = { books: number | null; pages: number | null };

const steps = { books: 1, pages: 500 } as const;
const most = { books: maxGoalBooks, pages: maxGoalPages } as const;

/**
 * Saves and removals of one year's goal go out one after the other, also those
 * of a window that has closed, so that the last act wins.
 */
export const inTurn = <T,>(
  queryClient: QueryClient,
  year: number,
  send: () => Promise<T>,
) =>
  queryClient
    .getMutationCache()
    .build(queryClient, {
      mutationFn: send,
      scope: { id: `goal:${year}` },
      // Without a connection it fails at once: signing out waits for it.
      networkMode: "always",
    })
    .execute(undefined);

/** "" is no goal of this kind, and so is what is not a number of 1 or more. */
const parse = (raw: string) => {
  const text = raw.trim();
  if (!text) return null;
  const value = Number(text);
  return /^\d+$/.test(text) && value >= 1 ? value : undefined;
};

/** What the window starts from and counts with. */
export type GoalFigures = {
  current: Targets | null;
  /** What is read in the year so far. */
  done: Amounts;
  /** What was read the year before; null without a book in it. */
  last: Amounts | null;
};

export function GoalDialog({
  year,
  figures,
  error,
  onRetry,
  onClose,
}: {
  year: number;
  /** Missing while they are fetched. */
  figures: GoalFigures | undefined;
  error: Error | null;
  onRetry: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("statistics");
  const booksInput = useRef<HTMLInputElement>(null);
  return (
    <Dialog open onOpenChange={(open) => open || onClose()}>
      <DialogContent
        title={t("goal.dialogTitle", { year })}
        layout="sheet"
        initialFocus={booksInput}
      >
        {figures ? (
          <GoalForm
            year={year}
            {...figures}
            booksInput={booksInput}
            onClose={onClose}
          />
        ) : error ? (
          <QueryError error={error} onRetry={onRetry} />
        ) : (
          <div aria-hidden className="flex flex-col gap-4">
            {["h-16", "h-5", "h-11"].map((height) => (
              <span
                key={height}
                className={cn(
                  "block rounded-lg bg-segment",
                  height,
                  lateIn.className,
                )}
                style={lateIn.style}
              />
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function GoalForm({
  year,
  current,
  done,
  last,
  booksInput,
  onClose,
}: GoalFigures & {
  year: number;
  booksInput: React.RefObject<HTMLInputElement | null>;
  onClose: () => void;
}) {
  const { t } = useTranslation(["journal", "statistics"]);
  const format = useFormat();
  const held = useHeld();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const gaveUpRemoval = useRef(false);
  const suggestion = suggestedGoal(last);
  const today = todayIso();
  const thisYear = Number(today.slice(0, 4));

  const [books, setBooks] = useState(() =>
    String(current ? (current.books ?? "") : suggestion.books),
  );
  const [pages, setPages] = useState(() =>
    String(current?.pages ?? suggestion.pages),
  );
  const [withPages, setWithPages] = useState(Boolean(current?.pages));
  const targets = {
    books: parse(books),
    pages: withPages ? parse(pages) : null,
  };

  const problem = () => {
    if (targets.books === undefined || targets.pages === undefined) {
      return t("statistics:goal.invalidNumber");
    }
    if (targets.books === null && targets.pages === null) {
      return t("statistics:goal.needTarget");
    }
    if ((targets.books ?? 0) > maxGoalBooks) {
      return t("statistics:goal.tooManyBooks", {
        max: format.number(maxGoalBooks),
      });
    }
    if ((targets.pages ?? 0) > maxGoalPages) {
      return t("statistics:goal.tooManyPages", {
        max: format.number(maxGoalPages),
      });
    }
    return null;
  };
  const invalid = problem();

  // The books field is there only now, after the window has opened.
  useEffect(() => booksInput.current?.focus(), [booksInput]);

  const save = useAction({
    errorMessage: (error) =>
      t(gaveUpRemoval.current ? "goal.notSavedKept" : "goal.notSaved", {
        reason: errorMessage(error),
      }),
    run: () => {
      // A removal that still waits would take the new goal away again.
      if (held.undo(`goal:${year}`)) gaveUpRemoval.current = true;
      const json = {
        books: targets.books ?? null,
        pages: targets.pages ?? null,
      };
      return inTurn(queryClient, year, () =>
        unwrap(
          api.statistics.goals[":year"].$put({
            param: { year: String(year) },
            json,
          }),
        ),
      );
    },
    settled: () => void invalidate(queryClient, "statistics"),
  });

  useEffect(() => {
    if (save.phase !== "done") return;
    const timer = setTimeout(onClose, 700);
    return () => clearTimeout(timer);
  }, [save.phase, onClose]);

  const remove = () => {
    held.hold({
      keys: [`goal:${year}`],
      name: t("goals.nameOf", { year }),
      message: t("goal.removed", { year }),
      send: (init) =>
        inTurn(queryClient, year, () =>
          unwrap(
            api.statistics.goals[":year"].$delete(
              { param: { year: String(year) } },
              { init },
            ),
          ),
        ),
      refresh: () => invalidate(queryClient, "statistics"),
    });
    onClose();
  };

  const readBefore = () => {
    const read = (said: "lastYear" | "soFar", count: number | undefined) =>
      count
        ? t(`goal.${said}`, { count, value: format.number(count) })
        : undefined;
    if (year > thisYear) return read("soFar", last?.books);
    if (year < thisYear) return undefined;
    return current ? read("soFar", done.books) : read("lastYear", last?.books);
  };
  const meaning = (kind: "books" | "pages", target: number) => {
    const says = goalMeaning(kind, {
      target,
      current: done[kind],
      year,
      today,
    });
    if (!says) return undefined;
    if (says.says === "reached") return t("goal.reached");
    const amount = { count: says.count, value: format.number(says.count) };
    if (kind === "books") {
      if (says.says === "perMonth") return t("goal.booksPerMonth", amount);
      if (says.says === "every") return t("goal.bookEvery", amount);
      return t("goal.booksPerDay", amount);
    }
    if (says.says === "perDay") return t("goal.pagesPerDay", amount);
    return t(
      says.says === "perWeek" ? "goal.pagesPerWeek" : "goal.pagesPerWeekNow",
      amount,
    );
  };
  const sentence = [
    readBefore(),
    ...(["books", "pages"] as const).map((kind) => {
      const target = targets[kind];
      return target && target <= most[kind] && meaning(kind, target);
    }),
  ]
    .filter(Boolean)
    .map((part) => (/[.!?]$/.test(part as string) ? part : `${part}.`))
    .join(" ");
  // Read to a screen reader once the number has stopped changing.
  const [settled, setSettled] = useState(sentence);
  useEffect(() => {
    const timer = setTimeout(setSettled, 700, sentence);
    return () => clearTimeout(timer);
  }, [sentence]);

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!invalid) save.press();
      }}
      className="flex flex-col gap-4"
    >
      <Stepper
        ref={booksInput}
        label={t("statistics:goal.booksLabel")}
        fewer={t("goal.fewerBooks")}
        more={t("goal.moreBooks")}
        value={books}
        step={steps.books}
        max={most.books}
        onChange={setBooks}
      />
      {withPages && (
        <Stepper
          label={t("statistics:goal.pagesLabel")}
          fewer={t("goal.fewerPages")}
          more={t("goal.morePages")}
          value={pages}
          step={steps.pages}
          max={most.pages}
          onChange={setPages}
        />
      )}
      <p aria-hidden className="text-ink-muted text-sm leading-5">
        {sentence}
      </p>
      <p role="status" className="sr-only">
        {settled}
      </p>
      {invalid && <FormError>{invalid}</FormError>}
      <ActionReason action={save} />
      <DialogFooter>
        <ActionButton
          action={{ ...save, press: () => !invalid && save.press() }}
          words={{ idle: t("goal.save"), done: t("goal.saved") }}
        />
        <Button
          type="button"
          variant="secondary"
          onClick={() => setWithPages(!withPages)}
        >
          {t(withPages ? "goal.onlyBooks" : "goal.addPages")}
        </Button>
        {current && (
          <Button type="button" variant="ghost" onClick={remove}>
            {t("statistics:goal.remove")}
          </Button>
        )}
      </DialogFooter>
    </form>
  );
}

/** A number with a button on each side; the arrow keys step it too. */
function Stepper({
  ref,
  label,
  fewer,
  more,
  value,
  step,
  max,
  onChange,
}: {
  ref?: React.Ref<HTMLInputElement>;
  label: string;
  fewer: string;
  more: string;
  value: string;
  step: number;
  max: number;
  onChange: (value: string) => void;
}) {
  const [said, setSaid] = useState("");
  const stepped = (by: 1 | -1) => {
    const next = String(
      steppedGoal(Number(value) || 0, by, { step, most: max }),
    );
    setSaid(next);
    onChange(next);
  };
  const button = (name: string, by: 1 | -1) => (
    <Button
      type="button"
      variant="secondary"
      aria-label={name}
      onClick={() => stepped(by)}
    >
      {by > 0 ? (
        <Plus aria-hidden size={18} />
      ) : (
        <Minus aria-hidden size={18} />
      )}
    </Button>
  );
  return (
    <div className="flex items-center gap-3">
      {button(fewer, -1)}
      <label className="flex min-w-0 flex-1 flex-col items-center text-ink-muted text-sm">
        <input
          ref={ref}
          inputMode="numeric"
          value={value}
          onChange={(event) => {
            setSaid("");
            onChange(event.target.value);
          }}
          onKeyDown={(event) => {
            // With two fields a form does not submit by itself.
            if (event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
              return;
            }
            const by = { ArrowUp: 1, ArrowDown: -1 } as const;
            const direction = by[event.key as keyof typeof by];
            if (!direction) return;
            event.preventDefault();
            stepped(direction);
          }}
          className="w-full rounded-md border border-control bg-surface py-1 text-center font-[560] font-serif text-3xl text-ink tabular-nums"
        />
        {label}
      </label>
      {button(more, 1)}
      <span role="status" className="sr-only">
        {said}
      </span>
    </div>
  );
}
