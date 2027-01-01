import { Check } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { fieldClass } from "../../components/ui/field";
import { useToast } from "../../components/ui/toast";
import { useAction } from "../../components/ui/use-action";
import { cn } from "../../lib/cn";
import { useErrorMessage } from "../../lib/use-error-message";
import { rowFieldClass, SettingRow } from "./setting-row";

/**
 * A text that saves itself: on Enter, on leaving the field, and when the page
 * goes away. One save goes after the other, so the last text typed wins.
 */
export function AutoField({
  anchor,
  label,
  hint,
  value,
  save,
  errorMessage,
  ...input
}: {
  anchor?: string;
  label: string;
  hint?: string;
  value: string;
  save(value: string, init?: RequestInit): Promise<unknown>;
  /** Why it was refused, where the app has no words of its own. */
  errorMessage?(error: Error): string | undefined;
  autoComplete?: string;
  maxLength?: number;
}) {
  const { t } = useTranslation("settings");
  const toast = useToast();
  const commonMessage = useErrorMessage();
  const why = (error: Error) => errorMessage?.(error) ?? commonMessage(error);
  const id = useId();
  const [text, setText] = useState(value);
  const typed = useRef(value);
  const wanted = useRef(value);
  const saved = useRef(value);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const saveNewest = useRef(save);
  saveNewest.current = save;

  const send = () => {
    const done = queue.current
      .catch(() => {})
      .then(async () => {
        while (wanted.current !== saved.current) {
          const next = wanted.current;
          await saveNewest.current(next);
          saved.current = next;
        }
      });
    queue.current = done;
    return done;
  };
  const action = useAction({ run: send, errorMessage: why });

  useEffect(() => {
    if (wanted.current !== saved.current) return;
    if (typed.current.trim() === saved.current) {
      typed.current = value;
      setText(value);
    }
    wanted.current = value;
    saved.current = value;
  }, [value]);

  const commit = () => {
    const next = typed.current.trim();
    wanted.current = next;
    // "Saved" or a reason still shows: start over.
    if (
      action.phase === "done" ||
      (action.phase === "failed" && next === saved.current)
    ) {
      action.leave();
    }
    if (next !== saved.current) action.press();
  };

  const onTheWayOut = useRef<(init?: RequestInit) => void>(() => {});
  onTheWayOut.current = (init) => {
    const next = typed.current.trim();
    if (next === saved.current) return;
    wanted.current = next;
    // A tab that closes takes the queue with it.
    const done = init ? saveNewest.current(next, init) : send();
    done.catch((error: Error) =>
      toast({ message: `${label}: ${why(error)}`, tone: "error" }),
    );
  };
  useEffect(() => {
    const onPageHide = () => onTheWayOut.current({ keepalive: true });
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      onTheWayOut.current();
    };
  }, []);

  return (
    <SettingRow
      anchor={anchor}
      title={label}
      hint={hint}
      error={action.error ? why(action.error) : undefined}
    >
      {(ids) => (
        <div className={cn("flex items-center gap-3", rowFieldClass)}>
          <span
            role="status"
            className="inline-flex items-center gap-1 font-medium text-accent text-sm"
          >
            {action.phase === "done" && (
              <>
                <Check aria-hidden size={16} />
                {t("saved")}
              </>
            )}
          </span>
          <input
            id={id}
            aria-labelledby={ids.title}
            aria-describedby={ids.hint}
            aria-invalid={action.error ? true : undefined}
            value={text}
            onChange={(event) => {
              typed.current = event.target.value;
              setText(event.target.value);
            }}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                commit();
              }
            }}
            className={cn(fieldClass, "h-[46px] min-w-0 flex-1 px-3.5")}
            {...input}
          />
        </div>
      )}
    </SettingRow>
  );
}
