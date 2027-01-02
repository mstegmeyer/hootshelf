import {
  type KeyboardEvent,
  type Ref,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn";
import { useErrorMessage } from "../../lib/use-error-message";
import { FormError } from "./field";
import { useToast } from "./toast";

export type EditInPlaceHandle = {
  /** As a press on the text does. */
  edit(): void;
  focus(): void;
};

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
  ref,
  empty,
  startOpen = false,
  onClose,
}: {
  value: string;
  /** What pressing the text does, which also names the field. */
  label: string;
  /** Names the button for a screen reader: the text first, then what it does. */
  pressLabel: string;
  maxLength: number;
  /** Said for a field that is left empty, which is not sent. */
  emptyMessage?: string;
  /** The text shown for no value, which then may also be saved empty. */
  empty?: string;
  /** Starts as the field. */
  startOpen?: boolean;
  /** The field is text again. */
  onClose?: (hadFocus: boolean) => void;
  save: (value: string) => Promise<unknown>;
  /** Why the server refused `value`, if the usual message does not say it. */
  reason?: (error: unknown, value: string) => string | undefined;
  className?: string;
  ref?: Ref<EditInPlaceHandle>;
}) {
  const { t } = useTranslation("common");
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const [draft, setDraft] = useState<string | undefined>(
    startOpen ? value : undefined,
  );
  const [error, setError] = useState<string>();
  const [isSaving, setSaving] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  /** Held while a save runs, and once the field is given up: both blur it. */
  const isDone = useRef(false);
  const errorId = useId();
  const isMounted = useRef(true);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const edit = () => {
    isDone.current = false;
    setDraft(value);
  };
  useImperativeHandle(ref, () => ({
    edit,
    focus: () => button.current?.focus(),
  }));

  const close = () => {
    const hadFocus = field.current === document.activeElement;
    isDone.current = true;
    flushSync(() => {
      setDraft(undefined);
      setError(undefined);
    });
    if (hadFocus) button.current?.focus();
    onClose?.(hadFocus);
  };

  const commit = async () => {
    if (draft === undefined || isDone.current) return;
    const typed = draft.trim();
    if (typed === value) {
      close();
      return;
    }
    if (!typed && empty === undefined) {
      setError(emptyMessage);
      return;
    }
    isDone.current = true;
    setSaving(true);
    try {
      await save(typed);
      close();
    } catch (refused) {
      const why = reason?.(refused, typed) ?? errorMessage(refused as Error);
      // The field that would say it is gone.
      if (!isMounted.current) {
        toast({
          message: t("errors.notSaved", { name: typed, reason: why }),
          tone: "error",
        });
        return;
      }
      isDone.current = false;
      setError(why);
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
        onClick={edit}
        className={cn(
          "max-w-full cursor-text rounded-lg text-left break-words hover:bg-chip",
          className,
        )}
      >
        {value || empty}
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
