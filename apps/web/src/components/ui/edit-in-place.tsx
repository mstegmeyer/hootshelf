import {
  type ChangeEvent,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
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

/** Runs `save` when the field is gone with its page, or the page itself is. */
export function useSaveOnLeaving(save: () => void) {
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => {
    const leave = () => latest.current();
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, []);
}

/**
 * Text that becomes a field on a press. Enter or leaving the field saves,
 * Escape brings the old text back, and a refusal keeps the field open with the
 * reason. Leaving the page saves it too. It takes the size of the text around it.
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
  multiline = false,
  inputMode,
  check,
  shown,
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
  /** Enter is a new line; Ctrl or Cmd with Enter saves. */
  multiline?: boolean;
  inputMode?: "numeric" | "decimal";
  /** Why a text is refused, before it is sent. */
  check?: (value: string) => string | null;
  /** What stands for the value while it is not a field. */
  shown?: ReactNode;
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
  const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  /** The value as the field opened: left like that, nothing is saved. */
  const start = useRef(value);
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
    start.current = value;
    setDraft(value);
  };
  useImperativeHandle(ref, () => ({
    edit,
    focus: () => button.current?.focus(),
  }));
  const isChanged = () =>
    draft !== undefined &&
    draft.trim() !== value &&
    draft.trim() !== start.current;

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
    if (!isChanged()) {
      close();
      return;
    }
    const refuse = (why: string | undefined) => {
      // The field that would say it is gone.
      if (!isMounted.current) {
        toast({
          message: t("errors.notSaved", { name: typed, reason: why }),
          tone: "error",
        });
        return;
      }
      setError(why);
    };
    if (!typed && empty === undefined) {
      refuse(emptyMessage);
      return;
    }
    const wrong = check?.(typed);
    if (wrong) {
      refuse(wrong);
      return;
    }
    isDone.current = true;
    setSaving(true);
    try {
      await save(typed);
      close();
    } catch (refused) {
      const why = reason?.(refused, typed) ?? errorMessage(refused as Error);
      isDone.current = false;
      refuse(why);
    }
    setSaving(false);
  };
  useSaveOnLeaving(() => {
    // One that is left as it was stays open should the page come back.
    if (isChanged()) void commit();
  });

  const onKeyDown = (event: KeyboardEvent) => {
    if (
      event.key === "Enter" &&
      (!multiline || event.ctrlKey || event.metaKey)
    ) {
      event.preventDefault();
      void commit();
    } else if (event.key === "Escape" && !isSaving) {
      event.preventDefault();
      close();
    }
  };

  const Field = (multiline ? "textarea" : "input") as "textarea";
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
        {shown ?? (value || empty)}
      </button>
    );
  }

  return (
    <span className={cn("block", className)}>
      <Field
        ref={field}
        data-keeps-escape
        aria-label={label}
        aria-invalid={error !== undefined}
        aria-describedby={error ? errorId : undefined}
        aria-busy={isSaving}
        readOnly={isSaving}
        inputMode={inputMode}
        rows={multiline ? 6 : undefined}
        value={draft}
        maxLength={maxLength}
        onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
          setDraft(event.target.value)
        }
        onKeyDown={onKeyDown}
        onBlur={() => void commit()}
        autoFocus
        onFocus={(event: FocusEvent<HTMLTextAreaElement>) => {
          if (!multiline) event.currentTarget.select();
        }}
        className="w-full min-w-0 rounded-lg border border-control bg-surface px-1"
      />
      <span id={errorId} className="block font-sans text-sm">
        <FormError>{error}</FormError>
      </span>
    </span>
  );
}
