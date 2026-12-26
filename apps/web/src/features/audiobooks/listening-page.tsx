import { skipLengths } from "@hootshelf/core";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../../components/shell/page-header";
import { SelectField } from "../../components/ui/select";
import { Switch } from "../../components/ui/switch";
import { useDocumentTitle } from "../../lib/document-title";
import { useFormat } from "../../lib/format";
import { usePlayerSettings } from "./player";
import { SpeedControl } from "./speed-control";

export function ListeningPage() {
  const { t } = useTranslation(["audiobooks", "settings"]);
  const format = useFormat();
  const { settings, change } = usePlayerSettings();
  const rewindId = useId();
  const title = t("settings:pages.listening.title");
  useDocumentTitle(title);

  return (
    <>
      <PageHeader title={title} />
      <div className="flex max-w-xl flex-col gap-5 rounded-xl border border-border bg-surface p-5">
        <div className="flex flex-col gap-1">
          <p className="flex justify-between gap-3 font-semibold text-[13px] leading-[18px]">
            <span>{t("player.speed")}</span>
            <span className="tabular-nums">
              {format.number(settings.rate)}×
            </span>
          </p>
          <SpeedControl />
        </div>
        {(["skipBack", "skipForward"] as const).map((key) => (
          <SelectField
            key={key}
            label={t(`listening.${key}`)}
            value={settings[key]}
            onChange={(event) => change({ [key]: Number(event.target.value) })}
          >
            {skipLengths.map((seconds) => (
              <option key={seconds} value={seconds}>
                {t("listening.seconds", { count: seconds })}
              </option>
            ))}
          </SelectField>
        ))}
        <div className="flex items-center justify-between gap-4">
          <div>
            <label htmlFor={rewindId} className="font-semibold text-sm">
              {t("listening.rewind")}
            </label>
            <p id={`${rewindId}-hint`} className="text-ink-muted text-sm">
              {t("listening.rewindHint")}
            </p>
          </div>
          <Switch
            id={rewindId}
            aria-describedby={`${rewindId}-hint`}
            checked={settings.rewind}
            onCheckedChange={(rewind) => change({ rewind })}
          />
        </div>
      </div>
    </>
  );
}
