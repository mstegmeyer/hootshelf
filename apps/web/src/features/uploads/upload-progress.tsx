import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";

/** How far an upload is, with the way to cancel it. */
export function UploadProgress({
  file,
  count,
  sent,
  total,
  onCancel,
}: {
  file: number;
  count: number;
  sent: number;
  total: number;
  onCancel: () => void;
}) {
  const { t } = useTranslation("uploads");
  const percent = total === 0 ? 0 : Math.floor((sent / total) * 100);
  const label = t("progress", { percent });

  return (
    <div className="flex flex-col gap-2">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 overflow-hidden rounded-full bg-sidebar"
      >
        <div
          className="h-full bg-accent transition-[width] duration-(--d-settle) ease-settle"
          style={{ width: `${percent}%` }}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-[13px] text-ink-muted leading-[18px]">
        <span>
          {count > 1
            ? `${label} · ${t("file", { number: file, count })}`
            : label}
        </span>
        <Button variant="secondary" onClick={onCancel}>
          {t("cancel")}
        </Button>
      </div>
    </div>
  );
}
