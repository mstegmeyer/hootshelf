import { type KeyboardEvent, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { FormError } from "../../components/ui/field";
import { cn } from "../../lib/cn";
import { useErrorMessage } from "../../lib/use-error-message";

/**
 * Text that becomes a field on a press. Enter or leaving the field saves,
 * Escape brings the old text back, and a refusal keeps the field open with the
 * reason. It takes the size of the text around it.
 */
export function EditInPlace({
  value,
  label,
  pressLabel,
  maxLength,
  emptyMessage,
  save,
  reason,
  className,
}: {
  value: string;
  /** What pressing the text does, which also names the field. */
  label: string;
  /** Names the button for a screen reader: the text first, then what it does. */
  pressLabel: string;
  maxLength: number;
  /** Said for a field that is left empty, which is not sent. */
  emptyMessage: string;
  save: (value: string) => Promise<unknown>;
  /** Why the server refused `value`, if the usual message does not say it. */
  reason?: (error: unknown, value: string) => string | undefined;
  className?: string;
}) {
  const errorMessage = useErrorMessage();
  const [draft, setDraft] = useState<string>();
  const [error, setError] = useState<string>();
  const [isSaving, setSaving] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  /** Held while a save runs, and once the field is given up: both blur it. */
  const isDone = useRef(false);
  const errorId = useId();

  const close = () => {
    const hadFocus = field.current === document.activeElement;
    isDone.current = true;
    flushSync(() => {
      setDraft(undefined);
      setError(undefined);
    });
    if (hadFocus) button.current?.focus();
  };

  const commit = async () => {
    if (draft === undefined || isDone.current) return;
    const typed = draft.trim();
    if (typed === value) {
      close();
      return;
    }
    if (!typed) {
      setError(emptyMessage);
      return;
    }
    isDone.current = true;
    setSaving(true);
    try {
      await save(typed);
      close();
    } catch (refused) {
      isDone.current = false;
      setError(reason?.(refused, typed) ?? errorMessage(refused as Error));
    }
    setSaving(false);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void commit();
    } else if (event.key === "Escape" && !isSaving) {
      event.preventDefault();
      close();
    }
  };

  if (draft === undefined) {
    return (
      <button
        ref={button}
        type="button"
        title={label}
        aria-label={pressLabel}
        onClick={() => {
          isDone.current = false;
          setDraft(value);
        }}
        className={cn(
          "max-w-full cursor-text rounded-lg text-left break-words hover:bg-chip",
          className,
        )}
      >
        {value}
      </button>
    );
  }

  return (
    <span className={cn("block", className)}>
      <input
        ref={field}
        aria-label={label}
        aria-invalid={error !== undefined}
        aria-describedby={error ? errorId : undefined}
        aria-busy={isSaving}
        readOnly={isSaving}
        value={draft}
        maxLength={maxLength}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={onKeyDown}
        onBlur={() => void commit()}
        // biome-ignore lint/a11y/noAutofocus: it takes the place of what was pressed
        autoFocus
        onFocus={(event) => event.currentTarget.select()}
        className="w-full min-w-0 rounded-lg border border-control bg-surface px-1"
      />
      <span id={errorId} className="block font-sans text-sm">
        <FormError>{error}</FormError>
      </span>
    </span>
  );
}
