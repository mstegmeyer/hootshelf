import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Heart } from "lucide-react";
import { useTranslation } from "react-i18next";
import { buttonVariants } from "../../components/ui/button";
import { instanceQuery } from "../../lib/session";
import { Section } from "../account/section";
import { SettingRow } from "./setting-row";
import { useSettingsTitle } from "./settings-title";

const supportUrl = "https://github.com/sponsors/mstegmeyer";
const guideUrl = "https://github.com/mstegmeyer/hootshelf/wiki";

const button = buttonVariants({ variant: "secondary" });

export function AboutPage() {
  const { t } = useTranslation(["settings", "common"]);
  const { data: instance } = useSuspenseQuery(instanceQuery);
  useSettingsTitle(t("pages.about.title"));

  return (
    <Section title={t("common:appName")}>
      <p className="font-semibold">
        {t("about.version", { version: instance.version })}
      </p>
      <div>
        <SettingRow
          anchor="support"
          title={t("about.support")}
          hint={t("about.supportHint")}
        >
          {() => (
            <a
              href={supportUrl}
              target="_blank"
              rel="noreferrer"
              className={button}
            >
              <Heart aria-hidden size={16} />
              {t("about.supportAction")}
            </a>
          )}
        </SettingRow>
        <SettingRow
          anchor="open-source"
          title={t("pages.openSource.title")}
          hint={t("about.openSourceHint")}
        >
          {() => (
            <Link to="/settings/open-source" className={button}>
              {t("about.openSourceAction")}
            </Link>
          )}
        </SettingRow>
        <SettingRow
          anchor="help"
          title={t("about.help")}
          hint={t("about.helpHint")}
        >
          {() => (
            <a
              href={guideUrl}
              target="_blank"
              rel="noreferrer"
              className={button}
            >
              <ArrowUpRight aria-hidden size={16} />
              {t("about.helpAction")}
            </a>
          )}
        </SettingRow>
      </div>
    </Section>
  );
}
