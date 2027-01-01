import { type ChangeEvent, useId } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn";
import { buttonVariants } from "./button";
import { labelClass } from "./field";

/**
 * Picks a file. The browser's own input is visually hidden but stays the
 * focusable control (keyboard and screen readers see a file field named
 * `label`); a label styled as the secondary button opens it, and the chosen
 * file's name is shown beside it. While it is `pending` it opens nothing, but
 * keeps the focus.
 */
export function FileButton({
  label,
  hint,
  fileName,
  onChange,
  invalid,
  pending,
  accept,
}: {
  label: string;
  hint?: string;
  /** The file in use, shown beside the button. Nothing: none chosen yet. */
  fileName?: string | null;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  invalid?: boolean;
  pending?: boolean;
  accept?: string;
}) {
  const { t } = useTranslation("common");
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span id={`${id}-label`} className={labelClass}>
        {label}
      </span>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
        <input
          id={id}
          type="file"
          accept={accept}
          aria-disabled={pending}
          onClick={(event) => {
            if (pending) event.preventDefault();
          }}
          aria-labelledby={`${id}-label`}
          aria-describedby={`${id}-name${hint ? ` ${id}-hint` : ""}`}
          aria-invalid={invalid || undefined}
          onChange={onChange}
          className="peer sr-only"
        />
        <label
          htmlFor={id}
          className={cn(
            buttonVariants({ variant: "secondary" }),
            "peer-focus-visible:outline-[2.5px] peer-focus-visible:outline-accent peer-focus-visible:outline-offset-2",
            invalid && "ring-2 ring-danger ring-inset",
            pending && "pointer-events-none opacity-60",
          )}
        >
          {t("form.chooseFile")}
        </label>
        <span
          id={`${id}-name`}
          className="min-w-0 break-words text-ink-muted text-sm"
        >
          {fileName ?? t("form.noFileChosen")}
        </span>
      </div>
      {hint && (
        <p
          id={`${id}-hint`}
          className="text-[13px] text-ink-muted leading-[18px]"
        >
          {hint}
        </p>
      )}
    </div>
  );
}
