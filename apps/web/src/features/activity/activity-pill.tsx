import type { TFunction } from "i18next";
import { CircleAlert } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { useHeldDeletions } from "../../lib/held";
import { type Activity, activities, useActivities } from "./activities";

const looks = {
  rail: "gap-3 rounded-[14px] bg-scrim/22 px-3 py-2.5",
  bar: "min-h-10 gap-2.5 rounded-[22px] px-3 py-1 text-ink",
};

/**
 * What runs while other pages are open, and how it went, until it is pressed.
 * The ended ones come first, since the others are still there afterwards.
 */
export function ActivityPill({ variant }: { variant: "rail" | "bar" }) {
  const { t } = useTranslation("activity");
  const format = useFormat();
  const all = useActivities();
  const shown = all.find(({ state }) => state !== "running") ?? all[0];
  if (!shown) return null;
  const { id, title, covers, share, state, stays, reason, open } = shown;
  const more = all.reduce((sum, { waiting }) => sum + waiting, all.length - 1);
  const percent =
    state === "running" && share !== null && format.percent(share);
  const className = cn(
    "flex w-full animate-pop items-center text-left font-[560] text-sm leading-[1.3] forced-colors:border",
    looks[variant],
  );
  const content = (
    <>
      <ActivityRing state={state} share={share} />
      <span
        className={cn(
          "flex min-w-0 flex-1 flex-col",
          variant === "bar" && "flex-row flex-wrap items-baseline gap-x-2",
        )}
      >
        <span className="max-w-full shrink-0">{wordsOf(shown, t)}</span>
        <small
          className={cn(
            "flex min-w-0 font-medium text-[13px] opacity-86",
            // Below the words where less room than this is left beside them.
            variant === "bar" && "flex-[1_1_6rem]",
          )}
        >
          {/* A title that is cut off takes the comma with it. */}
          <span className="truncate">
            {title}
            {percent && ","}
          </span>
          {percent && (
            <span className="shrink-0 whitespace-pre tabular-nums">
              {` ${percent}`}
            </span>
          )}
        </small>
        {reason && (
          <small className="w-full font-medium text-[13px] opacity-86">
            {reason}
          </small>
        )}
      </span>
      {covers && covers.length > 0 && (
        <span aria-hidden className="flex shrink-0 -space-x-2">
          {covers.map((url) => (
            <img
              key={url}
              src={url}
              alt=""
              className="h-7 w-5 rounded-[2px] object-cover"
            />
          ))}
        </span>
      )}
      {more > 0 && (
        <span className="shrink-0 tabular-nums">
          <span aria-hidden>+{format.number(more)}</span>
          <span className="sr-only">
            {t("more", { count: more, formatted: format.number(more) })}
          </span>
        </span>
      )}
    </>
  );
  if (!open) return <div className={className}>{content}</div>;
  return (
    <button
      type="button"
      onClick={() => {
        open();
        if (state !== "running" && !stays) activities.remove(id);
      }}
      className={cn(
        className,
        "cursor-pointer transition-colors",
        variant === "rail" ? "hover:bg-scrim/32" : "hover:bg-raised",
      )}
    >
      {content}
    </button>
  );
}

const wordsOf = ({ kind, state, text }: Activity, t: TFunction<"activity">) =>
  text && state !== "failed" ? text[state] : t(`${state}.${kind}`);

function ActivityRing({ state, share }: Pick<Activity, "state" | "share">) {
  if (state === "failed") {
    return <CircleAlert aria-hidden size={24} className="shrink-0" />;
  }
  const closed = state === "done" ? 1 : share;
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn(
        "size-6 shrink-0 overflow-visible",
        closed === null && "animate-ring-turn",
      )}
    >
      <circle cx={12} cy={12} r={10.5} className="opacity-25" />
      <circle
        cx={12}
        cy={12}
        r={10.5}
        pathLength={100}
        strokeDasharray={100}
        strokeDashoffset={100 - (closed ?? 0.32) * 100}
        transform="rotate(-90 12 12)"
        className="transition-[stroke-dashoffset] duration-(--d-settle) ease-settle"
      />
      {state === "done" && (
        <path
          d="M7.5 12.4l3.1 3.1 6-6.6"
          pathLength={20}
          strokeDasharray={20}
          className="animate-ring-check"
        />
      )}
    </svg>
  );
}

/** Reads out what starts and what ends, but not how far it is. */
export function ActivityAnnouncer() {
  const { t } = useTranslation("activity");
  const all = useActivities();
  const { announce } = useHeldDeletions();
  const said = useRef(new Map<string, Activity["state"]>());
  useEffect(() => {
    const news = all.filter(
      ({ id, state, quiet }) => !quiet && said.current.get(id) !== state,
    );
    said.current = new Map(all.map(({ id, state }) => [id, state]));
    if (news.length === 0) return;
    announce(
      news
        .map((activity) =>
          [wordsOf(activity, t), activity.title, activity.reason]
            .filter(Boolean)
            .join(", "),
        )
        .join(". "),
    );
  }, [all, announce, t]);
  return null;
}
