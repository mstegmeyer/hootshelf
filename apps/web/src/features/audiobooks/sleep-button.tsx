import {
  chapterAt,
  countdown,
  sleepMinutesLeft,
  timeLeft,
} from "@hootshelf/core";
import { Moon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { PickerPopup } from "../../components/ui/picker";
import { useFormat } from "../../lib/format";
import { usePlayer, usePlayerTime } from "./player";
import { SleepCard } from "./sleep-card";
import type { PlayerTone } from "./speed-button";
import { useSecondsLeft } from "./use-seconds-left";

/** The sleep timer, as a button that shows the time left, with its card. */
export function SleepButton({ tone = "bar" }: { tone?: PlayerTone }) {
  const { t } = useTranslation("audiobooks");
  const format = useFormat();
  const { sleep, sleepSpan, rate, line } = usePlayer();
  const time = usePlayerTime();
  const until = sleep?.kind === "time" ? sleep.until : null;
  const seconds = useSecondsLeft(until);
  const [open, setOpen] = useState(false);

  let status = t("player.sleep");
  let left: string | null = null;
  let share = 0;
  if (until !== null) {
    // Whole minutes, so that a screen reader's words change once a minute.
    status = t("player.sleepOn", {
      time: format.length(sleepMinutesLeft(until, Date.now()) * 60_000),
    });
    left = countdown(seconds * 1000);
    share = (seconds * 1000) / Math.max(1, sleepSpan);
  } else if (sleep?.kind === "chapter" && line) {
    const rest = Math.max(0, sleep.end - time);
    const { start, end } = chapterAt(line, time);
    status = t("player.sleepOnChapter");
    left = countdown(timeLeft(rest, rate));
    share = rest / Math.max(1, end - start);
  }

  return (
    <PickerPopup
      title={t("player.sleep")}
      open={open}
      onOpenChange={setOpen}
      align="end"
      popoverClassName="w-80 p-4"
      trigger={
        <Button
          variant={tone === "room" ? "glass" : "ghost"}
          aria-label={status}
          title={t("player.sleep")}
          className="h-11 min-w-11 gap-1.5 rounded-full px-2 tabular-nums"
        >
          {left === null ? (
            <Moon aria-hidden size={18} />
          ) : (
            <>
              <MoonRing share={share} />
              <span className="text-xs">{left}</span>
            </>
          )}
        </Button>
      }
    >
      <SleepCard onDone={() => setOpen(false)} />
    </PickerPopup>
  );
}

/** The moon in a ring of which `share` is left. */
function MoonRing({ share }: { share: number }) {
  return (
    <span className="relative flex size-7 shrink-0 items-center justify-center">
      <svg
        aria-hidden
        viewBox="0 0 28 28"
        fill="none"
        strokeWidth={2.5}
        className="-rotate-90 absolute inset-0"
      >
        <circle cx={14} cy={14} r={12.5} className="stroke-border" />
        <circle
          cx={14}
          cy={14}
          r={12.5}
          pathLength={100}
          strokeDasharray={`${Math.min(1, share) * 100} 100`}
          className="stroke-amber"
        />
      </svg>
      <Moon aria-hidden size={14} fill="currentColor" />
    </span>
  );
}
