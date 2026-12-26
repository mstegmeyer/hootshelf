import { useId } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "../../lib/format";

export function MoveProgress({ done, total }: { done: number; total: number }) {
  const { t } = useTranslation("file-patterns");
  const format = useFormat();
  const id = useId();
  return (
    <div role="status" className="flex w-full flex-col gap-2">
      <span id={id} className="font-medium text-sm">
        {t("moving", {
          done: format.number(done),
          total: format.number(total),
        })}
      </span>
      <progress
        aria-labelledby={id}
        value={done}
        max={total}
        className="h-1.5 w-full appearance-none overflow-hidden rounded-full border-0 bg-chip [&::-moz-progress-bar]:bg-accent [&::-webkit-progress-bar]:bg-chip [&::-webkit-progress-value]:bg-accent"
      />
    </div>
  );
}
