import { timeLeft } from "@hootshelf/core";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { PickerPopup } from "../../components/ui/picker";
import { useFormat } from "../../lib/format";
import { usePlayer, usePlayerSettings, usePlayerTime } from "./player";
import { SpeedSlider } from "./speed-control";

const chips = [1, 1.25, 1.5, 2];

/** On the player's bar, and on the room of the large player. */
export type PlayerTone = "bar" | "room";

/** The speed, as a round button with its card. */
export function SpeedButton({ tone = "bar" }: { tone?: PlayerTone }) {
  const { t } = useTranslation("audiobooks");
  const format = useFormat();
  const { rate } = usePlayer();
  const [open, setOpen] = useState(false);
  return (
    <PickerPopup
      title={t("player.speed")}
      open={open}
      onOpenChange={setOpen}
      align="end"
      popoverClassName="w-72 p-4"
      trigger={
        <Button
          variant={tone === "room" ? "glass" : "ghost"}
          aria-label={`${t("player.speed")} ${format.number(rate)}×`}
          className="h-11 min-w-11 rounded-full px-1.5 tabular-nums"
        >
          {format.number(rate)}×
        </Button>
      }
    >
      <SpeedCard />
    </PickerPopup>
  );
}

function SpeedCard() {
  const { t } = useTranslation("audiobooks");
  const format = useFormat();
  const { rate, line, previewRate } = usePlayer();
  const { change } = usePlayerSettings();
  const time = usePlayerTime();
  const dragged = useKeptAtLast((next: number) => change({ rate: next }));

  return (
    <div className="flex flex-col gap-3">
      <p className="text-center font-semibold text-2xl tabular-nums">
        {format.number(rate)}×
      </p>
      <SpeedSlider
        rate={rate}
        marks={chips}
        onSlide={(next) => {
          previewRate(next);
          dragged.hold(next);
        }}
        onRest={(next) => {
          previewRate(next);
          dragged.hold(next);
          dragged.keep();
        }}
      />
      {line && (
        <p className="text-center text-ink-muted text-sm">
          {t("player.restTakes", {
            time: format.length(
              timeLeft(Math.max(0, line.duration - time), rate),
            ),
          })}
        </p>
      )}
    </div>
  );
}

/**
 * Holds a value that is still changing until `keep`, and keeps it also when the
 * component goes away or the page is left before that.
 */
function useKeptAtLast<Value>(save: (value: Value) => void) {
  const held = useRef<{ value: Value }>(null);
  const saving = useRef(save);
  saving.current = save;
  const [kept] = useState(() => ({
    hold: (value: Value) => {
      held.current = { value };
    },
    keep: () => {
      if (held.current) saving.current(held.current.value);
      held.current = null;
    },
  }));
  useEffect(() => {
    window.addEventListener("pagehide", kept.keep);
    return () => {
      window.removeEventListener("pagehide", kept.keep);
      kept.keep();
    };
  }, [kept]);
  return kept;
}
