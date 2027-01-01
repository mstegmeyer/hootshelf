import {
  type Notice,
  type Software,
  softwareOf,
  withoutLineBreaks,
} from "@hootshelf/core";
import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Section } from "../account/section";
import { PartHeader } from "../settings/part-header";
import { useSettingsTitle } from "../settings/settings-title";
import { speechModels } from "../transcripts/speech-models";
import server from "./server.json";
import web from "./web.json";

function ExternalLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

/** One piece of software, which opens to show its licence. */
function SoftwareItem({ name, url, license, closed, text }: Software) {
  const { t } = useTranslation("third-party");
  return (
    <li className="border-border border-t first:border-t-0">
      <details className="group">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 py-2 text-sm [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1 break-words font-semibold">
            {name}
          </span>
          <span className="max-w-[50%] text-right text-ink-muted">
            {closed ? t("notOpenSource") : license}
          </span>
          <ChevronDown
            aria-hidden
            size={16}
            className="shrink-0 text-ink-muted group-open:rotate-180"
          />
        </summary>
        <div className="flex flex-col gap-3 pb-4 text-sm">
          <p>
            {closed && `${license} · `}
            <ExternalLink href={url}>
              {closed ? t("terms") : t("website")}
            </ExternalLink>
          </p>
          {text && (
            <p className="whitespace-pre-wrap break-words text-ink-muted text-xs leading-[18px]">
              {withoutLineBreaks(text)}
            </p>
          )}
        </div>
      </details>
    </li>
  );
}

function SoftwareSection({
  title,
  notices,
}: {
  title: string;
  notices: readonly Notice[];
}) {
  return (
    <Section title={title}>
      <ul>
        {softwareOf(notices).map((software) => (
          <SoftwareItem
            key={`${software.name} ${software.license}`}
            {...software}
          />
        ))}
      </ul>
    </Section>
  );
}

/** What the web app and the server contain that others made, with the licences. */
export function ThirdPartyPage() {
  const { t } = useTranslation(["third-party", "settings", "transcripts"]);
  const title = t("settings:pages.openSource.title");
  useSettingsTitle(t("settings:pages.about.title"));

  return (
    <>
      <PartHeader title={title} subtitle={t("intro")} />
      <div className="flex flex-col gap-6">
        <SoftwareSection title={t("web")} notices={web} />
        <SoftwareSection title={t("server")} notices={server} />
        <Section title={t("models")} intro={t("modelsIntro")}>
          <ul className="flex flex-col gap-3">
            {speechModels.map(
              ({ name, maker, converter, repository, license }) => (
                <li key={name} className="text-sm">
                  <p className="font-semibold">{name}</p>
                  <p className="text-ink-muted">
                    <ExternalLink href={maker.url}>{maker.name}</ExternalLink>
                    {" · "}
                    <ExternalLink href={`https://huggingface.co/${repository}`}>
                      {t("transcripts:transcribe.model.converter", {
                        name: converter,
                      })}
                    </ExternalLink>
                    {` · ${license}`}
                  </p>
                </li>
              ),
            )}
          </ul>
        </Section>
      </div>
    </>
  );
}
