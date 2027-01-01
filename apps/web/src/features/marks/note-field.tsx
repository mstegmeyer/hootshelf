import { maxMarkNote } from "@hootshelf/core";
import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { FormError } from "../../components/ui/field";
import { useToast } from "../../components/ui/toast";
import { useErrorMessage } from "../../lib/use-error-message";
import type { Mark } from "./marks";

/** Notes a save was refused for, which their field opens with again. */
const refused = new Map<string, { text: string; reason: string }>();

/**
 * A mark's note on its card. A press makes it a field; leaving the field or
 * Enter with Ctrl or Cmd saves, Escape brings the old note back.
 */
export function NoteField({
  mark,
  onSave,
  startOpen = false,
  onClose,
}: {
  mark: Mark;
  onSave: (mark: Mark, note: string | null) => Promise<void>;
  startOpen?: boolean;
  onClose?: () => void;
}) {
  const { t } = useTranslation("marks");
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const kept = refused.get(mark.id);
  const [draft, setDraft] = useState(
    kept?.text ?? (startOpen ? (mark.note ?? "") : undefined),
  );
  const [error, setError] = useState(kept?.reason);
  const [isSaving, setSaving] = useState(false);
  /** Whether the field was asked for, and so may take the cursor. */
  const [isAsked, setAsked] = useState(startOpen);
  const errorId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  /** Held while a save runs, and once the field is given up: both blur it. */
  const isDone = useRef(false);
  const isThere = useRef(true);

  const close = () => {
    const hadFocus = field.current === document.activeElement;
    isDone.current = true;
    refused.delete(mark.id);
    flushSync(() => {
      setDraft(undefined);
      setError(undefined);
    });
    if (hadFocus) button.current?.focus();
    onClose?.();
  };

  const save = async (text: string) => {
    isDone.current = true;
    setSaving(true);
    try {
      await onSave(mark, text.trim() || null);
      refused.delete(mark.id);
      if (isThere.current) close();
    } catch (failure) {
      const reason = errorMessage(failure as Error);
      refused.set(mark.id, { text, reason });
      if (isThere.current) {
        isDone.current = false;
        setError(reason);
      } else {
        const failed =
          mark.kind === "highlight" ? t("saveFailed") : t("failed");
        toast({ message: `${failed} ${reason}`, tone: "error" });
      }
    }
    setSaving(false);
  };

  const commit = () => {
    if (draft === undefined || isDone.current) return;
    if (draft.trim() === (mark.note ?? "")) close();
    else void save(draft);
  };

  // What is typed is also kept when the card goes or the page is left, and
  // neither of those blurs the field.
  const leave = useRef(() => {});
  leave.current = () => {
    if (draft === undefined || isDone.current || error !== undefined) return;
    if (draft.trim() !== (mark.note ?? "")) void save(draft);
  };
  useEffect(() => {
    isThere.current = true;
    const onHide = () => leave.current();
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      isThere.current = false;
      leave.current();
    };
  }, []);

  if (draft === undefined) {
    return (
      <button
        ref={button}
        type="button"
        title={mark.note ? t("editNote") : undefined}
        onClick={() => {
          isDone.current = false;
          setAsked(true);
          setDraft(mark.note ?? "");
        }}
        className={
          mark.note
            ? "min-h-11 w-full cursor-text whitespace-pre-line break-words rounded-lg text-left font-semibold text-sm hover:underline"
            : "min-h-11 w-full cursor-text rounded-lg text-left text-accent text-sm hover:underline"
        }
      >
        {mark.note ?? t("noteField")}
      </button>
    );
  }

  return (
    <div>
      <textarea
        ref={field}
        aria-label={t("yourNote")}
        aria-invalid={error !== undefined}
        aria-describedby={error ? errorId : undefined}
        aria-busy={isSaving}
        readOnly={isSaving}
        data-keeps-escape
        placeholder={t("noteField")}
        value={draft}
        maxLength={maxMarkNote}
        rows={3}
        // biome-ignore lint/a11y/noAutofocus: it takes the place of what was pressed
        autoFocus={isAsked}
        onFocus={({ currentTarget }) => {
          const end = currentTarget.value.length;
          currentTarget.setSelectionRange(end, end);
        }}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            commit();
          } else if (event.key === "Escape" && !isSaving) {
            event.preventDefault();
            event.stopPropagation();
            close();
          }
        }}
        className="block w-full resize-y rounded-lg border border-control bg-transparent p-2 text-sm"
      />
      <span id={errorId} className="block text-sm">
        <FormError>{error}</FormError>
      </span>
    </div>
  );
}
