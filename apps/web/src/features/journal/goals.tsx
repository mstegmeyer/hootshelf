import type { GoalTarget } from "@hootshelf/core";
import { formatGoalProgress } from "@hootshelf/locales/goal-text";
import { useQuery } from "@tanstack/react-query";
import { Pencil, Target } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { useFormat } from "../../lib/format";
import { useHeld } from "../../lib/held";
import { statisticsQuery } from "../statistics/queries";
import { GoalDialog } from "./goal-dialog";
import { JournalSection } from "./journal-section";
import type { Journal } from "./queries";

type Goal = { books: GoalTarget | null; pages: GoalTarget | null };

/** What one set out to read in a year, or everybody's in the household's year. */
export function Goals({
  journal,
  today,
  isSelf,
}: {
  journal: Journal;
  today: string;
  isSelf: boolean;
}) {
  const { t } = useTranslation("journal");
  const format = useFormat();
  const held = useHeld();
  const [editing, setEditing] = useState<number | null>(null);
  const { userId, year, statistics, reads } = journal;
  const { goal, memberGoals, pagesPerMonth } = statistics;

  if (userId === undefined) {
    if (memberGoals.length === 0) return null;
    return (
      <JournalSection title={t("goals.title")}>
        <ul className="flex flex-col gap-4">
          {memberGoals.map(({ user, ...goal }) => (
            <li key={user.id} className="flex flex-col gap-1">
              <b className="font-semibold text-sm">{user.name}</b>
              <GoalLines goal={goal} />
            </li>
          ))}
        </ul>
      </JournalSection>
    );
  }

  const shown = isSelf && held.has(`goal:${year}`) ? null : goal;
  if (!shown && !isSelf) return null;

  /** The month, from 0, in which the goal was reached, where that is known. */
  const reachedIn = (kind: "books" | "pages", target: number) => {
    if (kind === "books") {
      const day = reads.map((read) => read.endedOn).sort()[target - 1];
      return day ? Number(day.slice(5, 7)) - 1 : undefined;
    }
    const month = pagesPerMonth.findIndex(
      (_, at) =>
        pagesPerMonth.slice(0, at + 1).reduce((sum, n) => sum + n, 0) >= target,
    );
    return month < 0 ? undefined : month;
  };
  const planning =
    isSelf && year === Number(today.slice(0, 4)) && today.slice(5, 7) === "12";

  return (
    <JournalSection
      title={t("goals.title")}
      action={
        isSelf &&
        shown && (
          <Button variant="ghost" size="small" onClick={() => setEditing(year)}>
            <Pencil aria-hidden size={16} />
            {t("goals.change")}
          </Button>
        )
      }
    >
      {shown ? (
        <GoalLines
          goal={shown}
          reached={(kind, target) => {
            const month = reachedIn(kind, target);
            return month === undefined
              ? undefined
              : t("goals.reachedIn", {
                  month: format.month(new Date(year, month)),
                });
          }}
        />
      ) : (
        <Button
          variant="secondary"
          className="self-start"
          onClick={() => setEditing(year)}
        >
          <Target aria-hidden size={18} />
          {t("goals.set", { year })}
        </Button>
      )}
      {planning && (
        <Button
          variant="ghost"
          size="small"
          className="self-start"
          onClick={() => setEditing(year + 1)}
        >
          {t("goals.plan", { year: year + 1 })}
        </Button>
      )}
      {editing !== null && (
        <GoalWindow
          userId={userId}
          year={editing}
          onClose={() => setEditing(null)}
        />
      )}
    </JournalSection>
  );
}

/** The goal's window with what it counts from: this year and the one before. */
function GoalWindow({
  userId,
  year,
  onClose,
}: {
  userId: string;
  year: number;
  onClose: () => void;
}) {
  const held = useHeld();
  const now = useQuery(statisticsQuery(userId, year));
  const before = useQuery(statisticsQuery(userId, year - 1));
  if (!now.data || !before.data) return null;
  const goal = held.has(`goal:${year}`) ? null : now.data.goal;
  const amounts = (of: { booksFinished: number; pagesRead: number }) => ({
    books: of.booksFinished,
    pages: of.pagesRead,
  });
  return (
    <GoalDialog
      year={year}
      current={
        goal && {
          books: goal.books?.target ?? null,
          pages: goal.pages?.target ?? null,
        }
      }
      done={amounts(now.data)}
      last={before.data.booksFinished ? amounts(before.data) : null}
      onClose={onClose}
    />
  );
}

function GoalLines({
  goal,
  reached,
}: {
  goal: Goal;
  reached?: (kind: "books" | "pages", target: number) => string | undefined;
}) {
  const { t } = useTranslation("statistics");
  const format = useFormat();
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {(["books", "pages"] as const).map((kind) => {
        const item = goal[kind];
        if (!item) return null;
        const words = [
          formatGoalProgress(kind, item, t, format.number),
          item.current >= item.target && reached?.(kind, item.target),
        ];
        return (
          <div key={kind} className="flex flex-col gap-1.5 text-sm leading-5">
            <span className="tabular-nums">
              {words.filter(Boolean).join(", ")}
            </span>
            <span
              aria-hidden
              className="h-2 overflow-hidden rounded-round bg-chip"
            >
              <span
                className="block h-full rounded-round bg-read transition-[width] duration-(--d-settle) ease-settle"
                style={{
                  width: `${Math.min(1, item.current / item.target) * 100}%`,
                }}
              />
            </span>
          </div>
        );
      })}
    </div>
  );
}
