import type { GoalPace, GoalTarget } from "@hootshelf/core";
import {
  formatGoalPace,
  formatGoalPlan,
  formatGoalProgress,
  goalActualPercent,
  goalPercent,
} from "@hootshelf/locales/goal-text";
import {
  AlertTriangle,
  CheckCircle2,
  Target,
  Timer,
  TrendingUp,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { Card } from "./card";

export type GoalProgressData = {
  books: GoalTarget | null;
  pages: GoalTarget | null;
};

export type MemberGoalData = GoalProgressData & {
  user: { id: string; name: string };
};

export function PaceIcon({
  status,
  className,
}: {
  status: GoalPace["status"];
  className?: string;
}) {
  switch (status) {
    case "reached":
      return (
        <CheckCircle2
          aria-hidden
          size={14}
          className={cn("shrink-0", className)}
        />
      );
    case "ahead":
      return (
        <TrendingUp
          aria-hidden
          size={14}
          className={cn("shrink-0", className)}
        />
      );
    case "on_track":
      return (
        <Timer aria-hidden size={14} className={cn("shrink-0", className)} />
      );
    case "behind":
    case "missed":
      return (
        <AlertTriangle
          aria-hidden
          size={14}
          className={cn("shrink-0", className)}
        />
      );
    case "upcoming":
      return null;
  }
}

const badgeTone: Record<GoalPace["status"], string> = {
  reached: "bg-accent-tint text-accent",
  ahead: "bg-accent-tint text-accent",
  on_track: "bg-accent-tint text-accent",
  behind: "bg-lent-tint text-lent",
  missed: "bg-chip text-ink-muted",
  upcoming: "bg-chip text-ink-muted",
};

const barTone: Record<GoalPace["status"], string> = {
  reached: "bg-accent",
  ahead: "bg-accent",
  on_track: "bg-accent",
  behind: "bg-lent",
  missed: "bg-control",
  upcoming: "bg-accent",
};

function TargetRow({
  kind,
  item,
}: {
  kind: "books" | "pages";
  item: GoalTarget;
}) {
  const { t } = useTranslation("statistics");
  const format = useFormat();
  const progress = formatGoalProgress(kind, item, t, format.number);
  const paceText = formatGoalPace(kind, item.pace, t, format.number);
  const planText = formatGoalPlan(kind, item, t, format.number);
  const actualPercent = goalActualPercent(item);
  const barWidth = goalPercent(item);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-ink text-sm tabular-nums leading-5">
            {progress}
          </span>
          {paceText && (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium text-xs leading-4",
                badgeTone[item.pace.status],
              )}
            >
              <PaceIcon status={item.pace.status} />
              <span>{paceText}</span>
            </span>
          )}
        </div>
        <span className="font-semibold text-ink-muted text-sm tabular-nums leading-5">
          {format.number(actualPercent)}%
        </span>
      </div>
      <div aria-hidden className="h-2.5 overflow-hidden rounded-full bg-border">
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-(--d-settle) ease-settle",
            barTone[item.pace.status],
          )}
          style={{ width: `${barWidth}%` }}
        />
      </div>
      {planText && (
        <p className="text-ink-muted text-xs leading-4">{planText}</p>
      )}
    </div>
  );
}

/**
 * Displays the yearly reading goal on the Statistics page:
 * - For the signed-in user: their progress with an edit button, or a prompt to set one.
 * - For another member: their progress only if set (read-only).
 * - For the household: each member's goal only if set (hidden when none are set).
 */
export function GoalSection({
  year,
  isHousehold,
  isSelf,
  goal,
  memberGoals,
  onEdit,
}: {
  year: number;
  isHousehold: boolean;
  isSelf: boolean;
  goal: GoalProgressData | null;
  memberGoals: MemberGoalData[];
  onEdit: () => void;
}) {
  const { t } = useTranslation("statistics");

  if (isHousehold) {
    if (memberGoals.length === 0) return null;
    return (
      <Card title={t("goal.householdTitle")}>
        <ul className="flex flex-col gap-4">
          {memberGoals.map((member) => (
            <li key={member.user.id} className="flex flex-col gap-2.5">
              <span className="font-semibold text-sm leading-5">
                {member.user.name}
              </span>
              {member.books && <TargetRow kind="books" item={member.books} />}
              {member.pages && <TargetRow kind="pages" item={member.pages} />}
            </li>
          ))}
        </ul>
      </Card>
    );
  }

  if (!goal) {
    if (!isSelf) return null;
    return (
      <section
        aria-label={t("goal.title")}
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 md:px-5 md:py-3.5"
      >
        <p className="flex items-center gap-2 text-ink-muted text-sm leading-5">
          <Target aria-hidden size={16} className="shrink-0 text-accent" />
          <span>{t("goal.setForYear", { year })}</span>
        </p>
        <Button type="button" variant="secondary" onClick={onEdit}>
          {t("goal.set")}
        </Button>
      </section>
    );
  }

  return (
    <Card
      title={t("goal.title")}
      action={
        isSelf ? (
          <Button type="button" variant="secondary" onClick={onEdit}>
            {t("goal.edit")}
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3.5">
        {goal.books && <TargetRow kind="books" item={goal.books} />}
        {goal.pages && <TargetRow kind="pages" item={goal.pages} />}
      </div>
    </Card>
  );
}
