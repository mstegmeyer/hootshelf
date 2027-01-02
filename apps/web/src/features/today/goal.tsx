import { type GoalTarget, isTooEarlyToBeBehind } from "@hootshelf/core";
import {
  formatGoalPace,
  formatGoalProgress,
} from "@hootshelf/locales/goal-text";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { Button } from "../../components/ui/button";
import { useFormat } from "../../lib/format";
import { useHeld } from "../../lib/held";
import { sessionQuery } from "../../lib/session";
import { useToday } from "../../lib/use-today";
import { GoalWindow } from "../journal/goals";
import { statisticsQuery } from "../statistics/queries";

const share = (item: GoalTarget) => item.current / item.target;

const sentence = (text: string) =>
  `${text.charAt(0).toLocaleUpperCase()}${text.slice(1)}.`;

function Ring({ share }: { share: number }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 48 48"
      className="size-[54px] -rotate-90 fill-none stroke-[9px]"
    >
      <circle cx="24" cy="24" r="19" className="stroke-chip" />
      <circle
        cx="24"
        cy="24"
        r="19"
        pathLength="100"
        strokeDasharray={`${Math.min(1, share) * 100} 100`}
        className="stroke-amber transition-[stroke-dasharray] duration-(--d-settle) ease-settle"
      />
    </svg>
  );
}

/** How one stands with this year's goal, of two the one further behind. */
export function Goal() {
  const { t } = useTranslation(["today", "statistics", "journal"]);
  const { t: tStatistics } = useTranslation("statistics");
  const format = useFormat();
  const today = useToday();
  const year = Number(today.slice(0, 4));
  const isDecember = today.slice(5, 7) === "12";
  const userId = useQuery(sessionQuery).data?.user.id;
  const now = useQuery({
    ...statisticsQuery(userId, year),
    enabled: !!userId,
  });
  const next = useQuery({
    ...statisticsQuery(userId, year + 1),
    enabled: !!userId && isDecember,
  });
  const { has } = useHeld();
  const [editing, setEditing] = useState<number | null>(null);
  const close = useCallback(() => setEditing(null), []);

  if (now.isLoadingError) {
    return <QueryError error={now.error} onRetry={() => void now.refetch()} />;
  }
  if (!now.data || !userId) return null;
  const goal = has(`goal:${year}`) ? null : now.data.goal;
  const goals = (["pages", "books"] as const).flatMap((kind) => {
    const item = goal?.[kind];
    return item ? [{ kind, item }] : [];
  });
  const [shown, other] = goals.sort((a, b) => share(a.item) - share(b.item));
  const setNext =
    isDecember && next.data && (!next.data.goal || has(`goal:${year + 1}`));

  const button = (label: string, of: number) => (
    <Button variant="secondary" onClick={() => setEditing(of)}>
      {label}
    </Button>
  );

  let words: ReactNode = null;
  if (shown) {
    const { kind, item } = shown;
    const { current, target, pace } = item;
    const left = target - current;
    const amounts = {
      current: format.number(current),
      target: format.number(target),
      value: format.number(current),
      over: format.number(-left),
    };
    const done =
      left > 0
        ? null
        : left === 0
          ? kind === "pages"
            ? t("goal.pagesEven", amounts)
            : t("goal.booksEven", amounts)
          : kind === "pages"
            ? t("goal.pagesOver", amounts)
            : t("goal.booksOver", amounts);
    const heading =
      left <= 0
        ? t("goal.reached")
        : t(kind === "pages" ? "goal.pagesLeft" : "goal.booksLeft", {
            count: left,
            value: format.number(left),
          });
    const pacing =
      left > 0 && !isTooEarlyToBeBehind(pace, year, today)
        ? formatGoalPace(kind, pace, tStatistics, format.number)
        : null;
    words = (
      <p>
        <b className="block font-semibold">{heading}</b>
        {done ??
          [
            today.endsWith("-12-31") && t("goal.lastDay"),
            t("goal.read", amounts),
            pacing && sentence(pacing),
          ]
            .filter(Boolean)
            .join(" ")}
        {other && (
          <span className="block text-ink-muted text-sm">
            {formatGoalProgress(
              other.kind,
              other.item,
              tStatistics,
              format.number,
            )}
          </span>
        )}
      </p>
    );
  }

  return (
    <>
      {(shown || !isDecember || setNext) && (
        <section
          aria-label={tStatistics("goal.title")}
          className="grid grid-cols-[54px_minmax(0,1fr)] items-center gap-x-5 gap-y-2.5 md:grid-cols-[54px_minmax(0,1fr)_auto]"
        >
          <Ring share={shown ? share(shown.item) : 0} />
          {words ?? <p />}
          <div className="col-start-2 flex flex-wrap items-center gap-2 md:col-start-3">
            {shown && button(tStatistics("goal.edit"), year)}
            {!shown &&
              !isDecember &&
              button(t("journal:goals.set", { year }), year)}
            {setNext &&
              button(t("journal:goals.set", { year: year + 1 }), year + 1)}
          </div>
        </section>
      )}
      {editing !== null && (
        <GoalWindow userId={userId} year={editing} onClose={close} />
      )}
    </>
  );
}
