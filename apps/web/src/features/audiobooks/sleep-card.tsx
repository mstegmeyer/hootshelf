import {
  nearestSleepMinutes,
  type SleepChoice,
  sleepMinutesLeft,
  sleepPresets,
  sleepRange,
  typedSleepMinutes,
} from "@hootshelf/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/cn";
import { usePlayer } from "./player";

const ownMinutesKey = "player.sleepMinutes";

const preset =
  "h-11 bg-accent-tint px-1.5 font-semibold text-accent hover:bg-accent-tint hover:text-accent-hover";

/** The sleep timer: what to start, or what is left of the one that runs. */
export function SleepCard({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation("audiobooks");
  const { sleep, setSleep } = usePlayer();
  const [own, setOwn] = useState(
    () =>
      typedSleepMinutes(localStorage.getItem(ownMinutesKey) ?? "") ??
      sleepRange.first,
  );
  const setAndClose = (choice: SleepChoice) => {
    setSleep(choice);
    onDone();
  };

  if (sleep) {
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onDone();
        }}
        className="flex flex-col gap-4"
      >
        {sleep.kind === "chapter" ? (
          <p className="text-sm">{t("player.sleepOnChapter")}</p>
        ) : (
          <SleepMinutes
            label={t("player.sleepLeft")}
            minutes={sleepMinutesLeft(sleep.until, Date.now())}
            onChange={setSleep}
          />
        )}
        <div className="flex flex-col gap-2">
          {sleep.kind === "time" && (
            <Button type="submit">{t("player.sleepDone")}</Button>
          )}
          <Button variant="secondary" onClick={() => setAndClose("off")}>
            {t("player.sleepTurnOff")}
          </Button>
        </div>
      </form>
    );
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        localStorage.setItem(ownMinutesKey, String(own));
        setAndClose(own);
      }}
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-2">
        <div className="flex gap-2">
          {sleepPresets.map((count) => (
            <Button
              key={count}
              className={cn(preset, "flex-1")}
              onClick={() => setAndClose(count)}
            >
              {t("player.sleepMinutes", { count })}
            </Button>
          ))}
        </div>
        <Button className={preset} onClick={() => setAndClose("chapter")}>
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
      <Button type="submit">{t("player.sleepStart")}</Button>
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
          disabled={minutes <= sleepRange.min}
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
            className="w-16 bg-transparent text-right font-semibold text-3xl! tabular-nums placeholder:text-control"
          />
          <span className="font-semibold">{t("player.sleepUnit")}</span>
        </span>
        <Button
          variant="secondary"
          aria-label={t("player.sleepMore", { count: sleepRange.step })}
          disabled={minutes >= sleepRange.max}
          onClick={() => step(sleepRange.step)}
          className="h-11 w-14 rounded-full px-0 font-semibold"
        >
          +{sleepRange.step}
        </Button>
      </div>
    </div>
  );
}
