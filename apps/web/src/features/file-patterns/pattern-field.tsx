import {
  checkPattern,
  type PatternKind,
  type PatternProblem,
  type PatternWord,
  wordsOf,
} from "@hootshelf/core";
import { Braces } from "lucide-react";
import { Popover } from "radix-ui";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/cn";
import { applySuggestion, insertWord, typedWord } from "./insert-word";
import { examplePath } from "./preview-tree";
import { WordsPopup } from "./words-popup";

// The textarea and the copy that gives it its height must wrap alike.
const textClasses =
  "col-start-1 row-start-1 min-w-0 whitespace-pre-wrap px-3 py-2 font-mono text-sm leading-6 wrap-anywhere max-md:text-base pointer-coarse:text-base";

function useProblemText() {
  const { t } = useTranslation("file-patterns");
  return (problem: PatternProblem) =>
    "part" in problem
      ? t(`problems.${problem.code}`, { part: problem.part })
      : t(`problems.${problem.code}`);
}

/** The text once it has stayed the same for a moment. */
function useSettled(text: string) {
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), 1000);
    return () => clearTimeout(timer);
  }, [text]);
  return settled;
}

export function PatternField({
  kind,
  value,
  onChange,
  readOnly,
  saving,
}: {
  kind: PatternKind;
  value: string;
  onChange: (value: string) => void;
  readOnly: boolean;
  saving: boolean;
}) {
  const { t } = useTranslation("file-patterns");
  const problemText = useProblemText();
  const id = useId();
  const noteId = `${id}-note`;
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const insertedAt = useRef<number | null>(null);
  const leftField = useRef(false);
  const [selection, setSelection] = useState<[number, number]>([
    value.length,
    value.length,
  ]);
  const [openedBy, setOpenedBy] = useState<"typing" | "button" | null>(null);

  const problem = checkPattern(kind, value);
  // Announced only when typing pauses: half a pattern is always wrong.
  const settledProblem = checkPattern(kind, useSettled(value));
  const words = wordsOf(kind);
  const fitting = (text: string, cursor: number) => {
    const typed = typedWord(text, cursor)?.typed.toLowerCase();
    if (typed === undefined) return [];
    return words.filter((word) => word.startsWith(typed));
  };
  const matching = fitting(value, selection[0]);
  const open =
    !readOnly &&
    !saving &&
    (openedBy === "button" || (openedBy === "typing" && matching.length > 0));

  const pick = (word: PatternWord) => {
    const inserted = insertWord(value, selection, word);
    onChange(inserted.text);
    insertedAt.current = inserted.cursor;
    setSelection([inserted.cursor, inserted.cursor]);
    setOpenedBy(null);
  };

  // Tab then goes on from the field, as if there were no list.
  const leaveList = () => {
    leftField.current = true;
    field.current?.focus();
    setOpenedBy(null);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // A pattern is one line, however often it wraps.
    if (event.key === "Enter") event.preventDefault();
    if (event.key === "Tab" && open) leaveList();
    if (event.key === "ArrowDown" && open) {
      event.preventDefault();
      popup.current?.querySelector("button")?.focus();
    }
  };

  const suggestion =
    problem?.code === "unknownWord" &&
    problem.typed !== null &&
    problem.typedAt !== null &&
    problem.suggestion !== null
      ? {
          part: problem.part,
          typed: problem.typed,
          typedAt: problem.typedAt,
          suggestion: problem.suggestion,
        }
      : null;

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label
        id={`${id}-name`}
        htmlFor={id}
        className="font-semibold text-[13px] leading-[18px]"
      >
        {t(`fields.${kind}`)}
      </label>
      <Popover.Root
        open={open}
        onOpenChange={(next) => setOpenedBy(next && !saving ? "button" : null)}
      >
        <Popover.Anchor asChild>
          <div
            ref={box}
            className={cn(
              // The ring goes round the button too, which is part of the field.
              "flex rounded-lg border bg-surface has-[textarea:focus-visible]:outline-2 has-[textarea:focus-visible]:outline-offset-2",
              problem
                ? "border-danger has-[textarea:focus-visible]:outline-danger"
                : "border-control has-[textarea:focus-visible]:outline-accent",
            )}
          >
            <div className="grid min-w-0 flex-1">
              <textarea
                ref={field}
                id={id}
                rows={1}
                value={value}
                readOnly={readOnly || saving}
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                autoCorrect="off"
                aria-describedby={noteId}
                aria-invalid={problem !== null}
                onKeyDown={onKeyDown}
                onSelect={(event) => {
                  const { selectionStart, selectionEnd } = event.currentTarget;
                  setSelection([selectionStart, selectionEnd]);
                }}
                onChange={(event) => {
                  const { selectionStart, selectionEnd } = event.target;
                  const text = event.target.value.replace(/[\r\n]+/g, "");
                  onChange(text);
                  setSelection([selectionStart, selectionEnd]);
                  setOpenedBy(
                    fitting(text, selectionStart).length > 0 ? "typing" : null,
                  );
                }}
                className={cn(
                  textClasses,
                  "resize-none overflow-hidden rounded-l-lg bg-transparent text-ink focus-visible:outline-hidden",
                )}
              />
              <div aria-hidden className={cn(textClasses, "invisible")}>
                {`${value} `}
              </div>
            </div>
            <Popover.Trigger asChild>
              <button
                type="button"
                id={`${id}-words`}
                aria-label={t("insertWord")}
                aria-labelledby={`${id}-words ${id}-name`}
                title={t("insertWord")}
                disabled={readOnly}
                aria-disabled={saving}
                className="flex w-11 shrink-0 cursor-pointer items-center justify-center rounded-r-lg text-accent hover:bg-sidebar disabled:cursor-default disabled:opacity-60 aria-disabled:cursor-default aria-disabled:opacity-60"
              >
                <Braces aria-hidden size={18} />
              </button>
            </Popover.Trigger>
            <WordsPopup
              ref={popup}
              words={matching.length > 0 ? matching : words}
              onPick={pick}
              onLeave={leaveList}
              onOpenAutoFocus={(event) => {
                leftField.current = false;
                if (openedBy === "typing") event.preventDefault();
              }}
              onInteractOutside={(event) => {
                if (box.current?.contains(event.target as Node)) {
                  event.preventDefault();
                } else {
                  leftField.current = true;
                }
              }}
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                if (leftField.current) return;
                field.current?.focus();
                const cursor = insertedAt.current;
                if (cursor !== null) {
                  field.current?.setSelectionRange(cursor, cursor);
                  insertedAt.current = null;
                }
              }}
            />
          </div>
        </Popover.Anchor>
      </Popover.Root>
      {problem ? (
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-danger leading-[19px]">
          <span id={noteId} className="wrap-anywhere">
            {problemText(problem)}
          </span>
          {suggestion && !readOnly && (
            <Button
              variant="secondary"
              className="h-7 px-2.5 text-[13px] pointer-coarse:h-11"
              onClick={() => {
                const repaired = applySuggestion(value, suggestion);
                onChange(repaired);
                // Where the browser puts the cursor of a replaced text.
                setSelection([repaired.length, repaired.length]);
                field.current?.focus();
              }}
            >
              {t("problems.use", { word: suggestion.suggestion })}
            </Button>
          )}
        </div>
      ) : (
        <p
          id={noteId}
          className="text-[13px] text-ink-muted leading-[19px] wrap-anywhere"
        >
          {examplePath(kind, value)}
        </p>
      )}
      <span role="status" className="sr-only">
        {settledProblem && problemText(settledProblem)}
      </span>
      <span role="status" className="sr-only">
        {open && openedBy === "typing" ? t("wordsOpen") : ""}
      </span>
    </div>
  );
}
