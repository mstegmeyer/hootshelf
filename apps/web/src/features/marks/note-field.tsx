import { maxMarkNote } from "@hootshelf/core";
import { type CSSProperties, useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { FormError } from "../../components/ui/field";
import { useToast } from "../../components/ui/toast";
import { cn } from "../../lib/cn";
import { useErrorMessage } from "../../lib/use-error-message";
import { dangerOn, type ReaderPalette } from "../reader/settings";
import type { Mark } from "./marks";

/** Notes a save was refused for, which their field opens with again. */
const refused = new Map<string, { text: string; reason: string }>();

const fieldColours = (palette: ReaderPalette) =>
  ({
    borderColor: palette.muted,
    // The muted ink alone is too faint on sepia.
    "--note-hint": `color-mix(in srgb, ${palette.ink} 85%, ${palette.surface})`,
    "--note-error": dangerOn(palette),
  }) as CSSProperties;

/**
 * A mark's note on its card. A press makes it a field; leaving the field or
 * Enter with Ctrl or Cmd saves, Escape brings the old note back.
 */
export function NoteField({
  mark,
  onSave,
  palette,
  about,
  startOpen = false,
  onClose,
}: {
  mark: Mark;
  onSave: (mark: Mark, note: string | null) => Promise<void>;
  /** The reader's theme; elsewhere the field has the app's colours. */
  palette?: ReaderPalette;
  /** The id of what says which mark the note belongs to. */
  about?: string;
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
  const reason = useRef<HTMLSpanElement>(null);
  // Where the field stands at the end of what scrolls, the reason is below it.
  useEffect(() => {
    if (error) reason.current?.scrollIntoView({ block: "nearest" });
  }, [error]);
  /** Held while a save runs, and once the field is given up: both blur it. */
  const isDone = useRef(false);
  const isThere = useRef(true);
  const openedWith = useRef(mark.note ?? "");
  const isPressing = useRef(false);

  const isUntouched = (text: string) => text.trim() === openedWith.current;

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

  /** Closing moves what is around, which may be what is being pressed. */
  const afterPress = (then: () => void) => {
    if (!isPressing.current) return then();
    window.addEventListener("mouseup", () => setTimeout(then), { once: true });
  };

  const save = async (text: string) => {
    isDone.current = true;
    setSaving(true);
    try {
      await onSave(mark, text.trim() || null);
      refused.delete(mark.id);
      afterPress(() => {
        if (isThere.current) close();
      });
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
    if (!isUntouched(draft)) void save(draft);
    else if (!isPressing.current) close();
    else {
      afterPress(() => {
        if (isThere.current && field.current !== document.activeElement) {
          close();
        }
      });
    }
  };

  // What is typed is also kept when the card goes or the page is left, and
  // neither of those blurs the field.
  const leave = useRef(() => {});
  leave.current = () => {
    if (draft === undefined || isDone.current) return;
    // Not tried again, but what was typed since is what comes back.
    if (error !== undefined) {
      refused.set(mark.id, { text: draft, reason: error });
    } else if (!isUntouched(draft)) void save(draft);
  };
  useEffect(() => {
    isThere.current = true;
    const onHide = () => leave.current();
    const onDown = () => {
      isPressing.current = true;
    };
    const onUp = () => {
      isPressing.current = false;
    };
    window.addEventListener("mousedown", onDown, true);
    window.addEventListener("mouseup", onUp, true);
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("mousedown", onDown, true);
      window.removeEventListener("mouseup", onUp, true);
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
        aria-describedby={about}
        style={mark.note ? undefined : { color: palette?.accent }}
        onClick={() => {
          isDone.current = false;
          setAsked(true);
          openedWith.current = mark.note ?? "";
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
          // Ends or confirms what an input method is composing.
          if (event.nativeEvent.isComposing) {
            event.stopPropagation();
            return;
          }
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            commit();
          } else if (event.key === "Escape" && !isSaving) {
            event.preventDefault();
            event.stopPropagation();
            close();
          }
        }}
        className={cn(
          "block w-full resize-y rounded-lg border border-control bg-transparent p-2 text-sm",
          palette && "placeholder:text-(--note-hint)",
        )}
        style={palette && fieldColours(palette)}
      />
      <span
        ref={reason}
        id={errorId}
        className={cn("block text-sm", palette && "[&_p]:text-(--note-error)")}
        style={palette && fieldColours(palette)}
      >
        <FormError>{error}</FormError>
      </span>
    </div>
  );
}
