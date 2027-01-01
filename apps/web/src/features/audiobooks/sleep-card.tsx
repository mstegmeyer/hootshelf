import {
  countdown,
  nearestSleepMinutes,
  sleepPresets,
  sleepRange,
  typedSleepMinutes,
} from "@hootshelf/core";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/cn";
import { usePlayer } from "./player";
import { useSecondsLeft } from "./use-seconds-left";

const ownMinutesKey = "player.sleepMinutes";

const preset =
  "h-11 bg-accent-tint px-1.5 font-semibold text-accent hover:bg-accent-tint hover:text-accent-hover";

/** The sleep timer: what to start, or what is left of the one that runs. */
export function SleepCard({ onDone }: { onDone: () => void }) {
  const { sleep } = usePlayer();
  return (
    <KeepsFocus key={sleep ? "running" : "new"}>
      {sleep ? <RunningTimer onDone={onDone} /> : <NewTimer />}
    </KeepsFocus>
  );
}

/** Takes the focus when the buttons that had it have gone. */
function KeepsFocus({ children }: { children: ReactNode }) {
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (card.current?.contains(document.activeElement)) return;
    card.current?.querySelector("button")?.focus();
  }, []);
  return <div ref={card}>{children}</div>;
}

function RunningTimer({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation("audiobooks");
  const { sleep, setSleep, addSleepMinutes } = usePlayer();
  const until = sleep?.kind === "time" ? sleep.until : null;
  const seconds = useSecondsLeft(until);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-center font-semibold text-lg tabular-nums">
        {until === null
          ? t("player.sleepOnChapter")
          : t("player.sleepOn", { time: countdown(seconds * 1000) })}
      </p>
      <div className="flex flex-col gap-2">
        {until !== null && (
          <Button onClick={() => addSleepMinutes(sleepRange.step)}>
            {t("player.sleepAdd", { count: sleepRange.step })}
          </Button>
        )}
        <Button
          variant="secondary"
          onClick={() => {
            setSleep("off");
            onDone();
          }}
        >
          {t("player.sleepTurnOff")}
        </Button>
      </div>
    </div>
  );
}

function NewTimer() {
  const { t } = useTranslation("audiobooks");
  const { setSleep } = usePlayer();
  const [own, setOwn] = useState(
    () =>
      typedSleepMinutes(localStorage.getItem(ownMinutesKey) ?? "") ??
      sleepRange.first,
  );

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        localStorage.setItem(ownMinutesKey, String(own));
        setSleep(own);
      }}
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-2">
        <div className="flex gap-2">
          {sleepPresets.map((count) => (
            <Button
              key={count}
              className={cn(preset, "flex-1")}
              onClick={() => setSleep(count)}
            >
              {t("player.sleepMinutes", { count })}
            </Button>
          ))}
        </div>
        <Button className={preset} onClick={() => setSleep("chapter")}>
          {t("player.sleepChapter")}
        </Button>
      </div>
      <div className="border-border border-t pt-3">
        <SleepMinutes
          label={t("player.sleepOwn")}
          minutes={own}
          onChange={setOwn}
        />
      </div>
      <Button type="submit">
        {t("player.sleepStartMinutes", { count: own })}
      </Button>
    </form>
  );
}

/**
 * The minutes of the sleep timer, to type or to change in steps, both before
 * it starts and while it runs, as the phone apps have it.
 */
function SleepMinutes({
  label,
  minutes,
  onChange,
}: {
  label: string;
  minutes: number;
  onChange: (minutes: number) => void;
}) {
  const { t } = useTranslation("audiobooks");
  // What was typed while the field has the focus. It starts empty, with the
  // minutes behind it, so that the first digit replaces them.
  const [typed, setTyped] = useState<string | null>(null);
  const step = (by: number) => onChange(nearestSleepMinutes(minutes + by));

  return (
    <div className="flex flex-col gap-2">
      <p className="font-semibold text-ink-muted text-sm">{label}</p>
      <div className="flex items-center justify-between gap-3">
        <Button
          variant="secondary"
          aria-label={t("player.sleepLess", { count: sleepRange.step })}
          aria-disabled={minutes <= sleepRange.min}
          onClick={() => step(-sleepRange.step)}
          className="h-11 w-14 rounded-full px-0 font-semibold"
        >
          −{sleepRange.step}
        </Button>
        <span className="flex items-baseline gap-1.5 border-accent border-b-2 px-1">
          <input
            aria-label={label}
            inputMode="numeric"
            maxLength={3}
            value={typed ?? String(minutes)}
            placeholder={String(minutes)}
            onFocus={() => setTyped("")}
            onBlur={() => setTyped(null)}
            onChange={(event) => {
              const next = typedSleepMinutes(event.target.value);
              setTyped(next === null ? "" : String(next));
              if (next !== null) onChange(next);
            }}
            // Important, as small screens set every field to 16 px.
            className="w-16 bg-transparent text-right font-semibold text-3xl! tabular-nums"
          />
          <span className="font-semibold">{t("player.sleepUnit")}</span>
        </span>
        <Button
          variant="secondary"
          aria-label={t("player.sleepMore", { count: sleepRange.step })}
          aria-disabled={minutes >= sleepRange.max}
          onClick={() => step(sleepRange.step)}
          className="h-11 w-14 rounded-full px-0 font-semibold"
        >
          +{sleepRange.step}
        </Button>
      </div>
    </div>
  );
}
