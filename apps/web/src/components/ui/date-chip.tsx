import { todayIso } from "@hootshelf/core";
import { Calendar } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "./button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./dropdown-menu";
import { FormError } from "./field";

function yesterday() {
  const day = new Date(`${todayIso()}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

/**
 * A day that is text until it is pressed: a menu of the likely ones, and for
 * any other a date field in the same spot, which saves when it is left.
 */
export function DateChip({
  value,
  label,
  min,
  max = todayIso(),
  unknown = false,
  outOfRange,
  save,
}: {
  value: string | null;
  /** The chip's text, which says which day this is. */
  label: string;
  min?: string;
  max?: string;
  /** Whether "I do not remember" is offered. */
  unknown?: boolean;
  /** Why a day up to today but outside `min` and `max` is not taken. */
  outOfRange?: string;
  save: (day: string | null) => void;
}) {
  const { t } = useTranslation("common");
  const chip = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  // What the field holds; null while the chip shows.
  const [typed, setTyped] = useState<string | null>(null);

  // After the menu, which takes the focus back to its chip as it goes.
  const isTyping = typed !== null;
  useEffect(() => {
    if (!isTyping) return;
    const timer = setTimeout(() => field.current?.focus());
    return () => clearTimeout(timer);
  }, [isTyping]);

  const isAllowed = (day: string) => (!min || day >= min) && day <= max;
  const choose = (day: string | null) => {
    if (day !== value) save(day);
  };
  const [isRefused, setIsRefused] = useState(false);
  const close = () => {
    setTyped(null);
    setIsRefused(false);
  };
  const backToChip = () => requestAnimationFrame(() => chip.current?.focus());
  /** Takes the typed day; one that cannot be stays, with the reason. */
  const leave = () => {
    if (typed && !isAllowed(typed)) {
      setIsRefused(true);
      return false;
    }
    if (typed) choose(typed);
    close();
    return true;
  };
  // A window closed over the field takes a typed day with it all the same.
  const latest = useRef(() => {});
  latest.current = () => {
    if (typed && isAllowed(typed)) choose(typed);
  };
  useEffect(() => () => latest.current(), []);

  if (typed !== null) {
    return (
      <span className="flex flex-col items-center gap-1">
        <input
          ref={field}
          type="date"
          aria-label={label}
          data-keeps-escape
          min={min}
          max={max}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          onBlur={leave}
          onKeyDown={(event) => {
            if (event.key !== "Enter" && event.key !== "Escape") return;
            event.preventDefault();
            if (event.key === "Escape") close();
            else if (!leave()) return;
            backToChip();
          }}
          className="h-(--h-small) rounded-round bg-chip px-3.5 text-ink text-sm touch:text-base"
        />
        <FormError>
          {isRefused && typed && !isAllowed(typed)
            ? typed > todayIso()
              ? t("errors.dayInFuture")
              : outOfRange
            : undefined}
        </FormError>
      </span>
    );
  }
  const days = [
    { words: t("dayMenu.today"), day: todayIso() },
    { words: t("dayMenu.yesterday"), day: yesterday() },
  ].filter(({ day }) => isAllowed(day));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button ref={chip} variant="secondary" size="small">
          <Calendar aria-hidden size={16} />
          {label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {days.map(({ words, day }) => (
          <DropdownMenuItem key={words} onSelect={() => choose(day)}>
            {words}
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem onSelect={() => setTyped(value ?? max)}>
          {t("dayMenu.other")}
        </DropdownMenuItem>
        {unknown && (
          <DropdownMenuItem onSelect={() => choose(null)}>
            {t("dayMenu.unknown")}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
