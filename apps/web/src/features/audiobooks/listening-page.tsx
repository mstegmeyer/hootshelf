import { skipLengths } from "@hootshelf/core";
import { Play, RotateCcw, RotateCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { Segmented } from "../../components/ui/segmented";
import { Switch } from "../../components/ui/switch";
import { useFormat } from "../../lib/format";
import { Section } from "../account/section";
import { SettingRow } from "../settings/setting-row";
import { useSettingsTitle } from "../settings/settings-title";
import { usePlayerSettings } from "./player";
import { SpeedControl } from "./speed-control";

const tenHoursMs = 10 * 60 * 60 * 1000;

export function ListeningPage() {
  const { t } = useTranslation(["audiobooks", "settings"]);
  const format = useFormat();
  const { settings, change } = usePlayerSettings();
  useSettingsTitle(t("settings:pages.listening.title"));

  return (
    <Section title={t("listening.player")} intro={t("listening.playerIntro")}>
      {/* Only to try the feel of it: nothing plays. */}
      <div
        aria-hidden
        className="flex items-center justify-center gap-3.5 rounded-[18px] bg-raised p-4.5 tabular-nums"
      >
        <Button variant="secondary" size="big" tabIndex={-1}>
          <RotateCcw size={20} />
          {settings.skipBack}
        </Button>
        <Button tabIndex={-1} className="size-14 rounded-full p-0">
          <Play size={22} fill="currentColor" />
        </Button>
        <Button variant="secondary" size="big" tabIndex={-1}>
          <RotateCw size={20} />
          {settings.skipForward}
        </Button>
      </div>
      <div>
        {(["skipBack", "skipForward"] as const).map((key) => (
          <SettingRow
            key={key}
            anchor={key === "skipBack" ? "skip-back" : "skip-forward"}
            title={t(`listening.${key}`)}
            hint={t("listening.inSeconds")}
          >
            {() => (
              <Segmented
                kind="choice"
                name={key}
                label={t(`listening.${key}`)}
                className="flex"
                itemClassName="flex min-w-11 items-center justify-center px-3 tabular-nums"
                value={String(settings[key])}
                onChange={(seconds) => change({ [key]: Number(seconds) })}
                items={skipLengths.map((seconds) => ({
                  value: String(seconds),
                  label: seconds,
                }))}
              />
            )}
          </SettingRow>
        ))}
        <SettingRow
          anchor="speed"
          title={`${t("player.speed")} ${format.number(settings.rate)}×`}
          hint={t("listening.tenHours", {
            duration: format.length(tenHoursMs / settings.rate),
          })}
        >
          {() => <SpeedControl className="basis-full" />}
        </SettingRow>
        <SettingRow
          anchor="rewind"
          title={t("listening.rewind")}
          hint={t("listening.rewindHint")}
        >
          {(ids) => (
            <Switch
              aria-labelledby={ids.title}
              aria-describedby={ids.hint}
              checked={settings.rewind}
              onCheckedChange={(rewind) => change({ rewind })}
            />
          )}
        </SettingRow>
      </div>
    </Section>
  );
}
