import type { PatternWord } from "@hootshelf/core";
import { Popover } from "radix-ui";
import type { ComponentProps, KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { wordExamples } from "./samples";

function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  const buttons = [...event.currentTarget.querySelectorAll("button")];
  const index = buttons.indexOf(event.target as HTMLButtonElement);
  buttons.at((index + step) % buttons.length)?.focus();
}

/** The words that work in a field. Goes inside the field's `Popover.Root`. */
export function WordsPopup({
  words,
  onPick,
  onLeave,
  ...props
}: ComponentProps<typeof Popover.Content> & {
  words: readonly PatternWord[];
  onPick: (word: PatternWord) => void;
  /** Tab leaves the list: it is no dialog that keeps the focus. */
  onLeave: () => void;
}) {
  const { t } = useTranslation("file-patterns");
  return (
    <Popover.Content
      aria-label={t("insertWord")}
      align="end"
      sideOffset={4}
      collisionPadding={8}
      onKeyDown={(event) => {
        // Runs before Radix's focus loop and the browser's own Tab, which
        // then both start from where this puts the focus.
        if (event.key === "Tab") onLeave();
        else moveFocus(event);
      }}
      className="z-[70] max-h-(--radix-popover-content-available-height) w-[340px] max-w-[calc(100vw-16px)] overflow-y-auto rounded-xl border border-border bg-surface p-1.5 shadow-xl"
      {...props}
    >
      {words.map((word) => (
        <button
          key={word}
          type="button"
          onClick={() => onPick(word)}
          className="flex min-h-9 w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 text-left text-[13px] hover:bg-raised pointer-coarse:min-h-11"
        >
          <span className="font-mono font-semibold text-accent-hover">
            {`{${word}}`}
          </span>
          <span className="text-ink-muted">{wordExamples[word]}</span>
        </button>
      ))}
      <p className="mx-1 mt-1.5 border-border border-t px-1.5 pt-2 pb-1 text-[13px] text-ink-muted leading-[18px]">
        {t("wordsHint")}
      </p>
    </Popover.Content>
  );
}
