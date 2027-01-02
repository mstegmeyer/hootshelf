import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { DialogFooter } from "../../components/ui/dialog";
import { SelectField } from "../../components/ui/select";
import { cn } from "../../lib/cn";
import { useFormat } from "../../lib/format";
import { speechLanguage } from "./can-transcribe";
import { downloadSize, type SpeechModel } from "./speech-models";
import { isPhone } from "./transcriber-provider";

function useDownloadSize() {
  const format = useFormat();
  return (model: SpeechModel) =>
    format.fileSize(Math.round(downloadSize(model) / 1e6) * 1e6);
}

/** One of the models to choose from; `onChoose` is missing when there is no choice. */
function ModelCard({
  model,
  group,
  checked,
  onChoose,
}: {
  model: SpeechModel;
  group: string;
  checked: boolean;
  onChoose?: () => void;
}) {
  const { t } = useTranslation("transcripts");
  const size = useDownloadSize();
  const id = useId();
  const { name, place, maker, converter, license, repository } = model;
  const Choice = onChoose ? "label" : "div";
  const link = (href: string, text: string) => (
    <a href={href} target="_blank" rel="noreferrer">
      {text}
    </a>
  );
  return (
    <div
      className={cn(
        "flex flex-col gap-0.5 border-border border-t px-3.5 py-3 text-[13px] text-ink-muted leading-[18px] first-of-type:border-t-0",
        onChoose && checked && "bg-accent-tint-light",
      )}
    >
      <Choice
        className={cn("flex items-start gap-3", onChoose && "cursor-pointer")}
      >
        {onChoose && (
          <input
            type="radio"
            name={group}
            checked={checked}
            onChange={onChoose}
            aria-labelledby={`${id}-label`}
            aria-describedby={`${id}-text`}
            className="mt-px size-[18px] shrink-0 accent-accent"
          />
        )}
        <span className="flex min-w-0 flex-col gap-0.5">
          <span id={`${id}-label`} className="font-semibold text-ink text-sm">
            {t(`transcribe.model.${place}.title`)}
          </span>
          <span id={`${id}-text`} className="flex flex-col gap-0.5">
            <span>
              {name} · {size(model)} · {license}
            </span>
            <span>{t(`transcribe.model.${place}.text`)}</span>
          </span>
        </span>
      </Choice>
      {/* Outside the label, where a click on a link would also choose. */}
      <p className={cn(onChoose && "pl-[30px]")}>
        {link(maker.url, t("transcribe.model.maker", { name: maker.name }))}
        {" · "}
        {link(
          `https://huggingface.co/${repository}`,
          t("transcribe.model.converter", { name: converter }),
        )}
      </p>
    </div>
  );
}

/** The language and the model to transcribe with, and what to know before. */
export function StartForm({
  models,
  bookLanguage,
  action,
  onStart,
  children,
}: {
  /** At least one, the best first. */
  models: readonly SpeechModel[];
  bookLanguage: string | null;
  action: string;
  onStart: (chosen: { language: string; model: string }) => Promise<void>;
  /** More buttons. */
  children?: ReactNode;
}) {
  const { t } = useTranslation("transcripts");
  const format = useFormat();
  const size = useDownloadSize();
  const group = useId();
  const [language, setLanguage] = useState(
    () => speechLanguage(bookLanguage, models) ?? "",
  );
  const [chosen, setChosen] = useState<string>();
  const [isStarting, setIsStarting] = useState(false);

  if (bookLanguage && !speechLanguage(bookLanguage, models)) {
    return (
      <>
        <p className="text-sm">
          {t("transcribe.cannot.language", {
            language: format.language(bookLanguage),
          })}
        </p>
        {children && <DialogFooter>{children}</DialogFooter>}
      </>
    );
  }

  const offered = language
    ? models.filter((model) => model.languages.includes(language))
    : models;
  const model = (offered.find(({ name }) => name === chosen) ??
    offered[0]) as SpeechModel;
  const languages = [...new Set(models.flatMap((model) => model.languages))]
    .map((code) => ({ code, name: format.language(code) ?? code }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <SelectField
        label={t("transcribe.language")}
        value={language}
        onChange={(event) => setLanguage(event.target.value)}
      >
        <option value="" disabled>
          {t("transcribe.chooseLanguage")}
        </option>
        {languages.map(({ code, name }) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </SelectField>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 font-semibold text-[13px]">
          {t("transcribe.model.label")}
        </legend>
        <div className="overflow-hidden rounded-xl border border-border">
          {offered.map((one) => (
            <ModelCard
              key={one.name}
              model={one}
              group={group}
              checked={one === model}
              onChoose={
                offered.length > 1 ? () => setChosen(one.name) : undefined
              }
            />
          ))}
        </div>
      </fieldset>
      <p className="text-sm">
        {t("transcribe.energy")}
        {isPhone && ` ${t("transcribe.keepInFront")}`}
      </p>
      <DialogFooter>
        <Button
          disabled={!language}
          pending={isStarting}
          onClick={async () => {
            setIsStarting(true);
            await onStart({ language, model: model.name });
            setIsStarting(false);
          }}
        >
          {action}
        </Button>
        {children}
      </DialogFooter>
      <p className="text-[13px] text-ink-muted leading-[18px]">
        {t("transcribe.firstTime", { size: size(model) })}
        {isPhone && ` ${t("transcribe.mobileData")}`}
      </p>
    </>
  );
}
