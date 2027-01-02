import { nearestRate, rateRange } from "@hootshelf/core";
import { Minus, Plus } from "lucide-react";
import { Slider } from "radix-ui";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { usePlayerSettings } from "./player";

const marks = [0.5, 1, 1.5, 2];
// The slider counts whole steps, so no speed carries a rounding error.
const stepsOf = (rate: number) => Math.round(rate / rateRange.step);

const stepButton =
  "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink hover:bg-raised disabled:cursor-default disabled:opacity-40";

const label = (format: ReturnType<typeof useFormat>, value: number) =>
  `${format.number(value)}×`;

/** The speed's slider with the speeds that are one press away under it. */
export function SpeedSlider({
  rate,
  marks,
  onSlide,
  onRest,
}: {
  rate: number;
  marks: readonly number[];
  /** Where the thumb is on its way. */
  onSlide: (rate: number) => void;
  /** Where it was let go, or the speed that was pressed. */
  onRest: (rate: number) => void;
}) {
  const { t } = useTranslation("audiobooks");
  const format = useFormat();
  const rateOf = (steps: number) => nearestRate(steps * rateRange.step);

  return (
    <div className="min-w-0 flex-1">
      <Slider.Root
        min={stepsOf(rateRange.min)}
        max={stepsOf(rateRange.max)}
        step={1}
        value={[stepsOf(rate)]}
        onValueChange={([steps = 0]) => onSlide(rateOf(steps))}
        onValueCommit={([steps = 0]) => onRest(rateOf(steps))}
        className="relative flex h-11 touch-none select-none items-center"
      >
        <Slider.Track className="relative h-1 grow rounded-full bg-border">
          <Slider.Range className="absolute h-full rounded-full bg-accent" />
        </Slider.Track>
        <Slider.Thumb
          aria-label={t("player.speed")}
          aria-valuetext={label(format, rate)}
          className="block size-4 cursor-pointer rounded-full bg-accent shadow focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
        />
      </Slider.Root>
      {/* Pulled out so that each number is under the thumb's middle. */}
      <div className="-mx-3 flex justify-between">
        {marks.map((mark) => (
          <button
            key={mark}
            type="button"
            onClick={() => onRest(mark)}
            className={cn(
              "h-8 w-10 cursor-pointer rounded-md text-ink-muted text-xs tabular-nums hover:bg-raised",
              mark === rate && "font-semibold text-ink",
            )}
          >
            {label(format, mark)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The speed as a slider with minus and plus, as the phone apps have it. */
export function SpeedControl({ className }: { className?: string }) {
  const { t } = useTranslation("audiobooks");
  const {
    settings: { rate },
    change,
  } = usePlayerSettings();
  const choose = (value: number) => {
    const next = nearestRate(value);
    if (next !== rate) change({ rate: next });
  };

  return (
    <div className={cn("flex items-start gap-1", className)}>
      <button
        type="button"
        aria-label={t("player.slower")}
        disabled={rate <= rateRange.min}
        onClick={() => choose(rate - rateRange.step)}
        className={stepButton}
      >
        <Minus aria-hidden size={20} />
      </button>
      <SpeedSlider rate={rate} marks={marks} onSlide={choose} onRest={choose} />
      <button
        type="button"
        aria-label={t("player.faster")}
        disabled={rate >= rateRange.max}
        onClick={() => choose(rate + rateRange.step)}
        className={stepButton}
      >
        <Plus aria-hidden size={20} />
      </button>
    </div>
  );
}
