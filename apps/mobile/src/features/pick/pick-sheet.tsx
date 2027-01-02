import { languageOptions } from "@hootshelf/core";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { listGenres } from "../../data/genres.ts";
import { listLanguages } from "../../data/library.ts";
import { listSeries } from "../../data/series.ts";
import { useFormat } from "../../format.ts";
import { useLocalData } from "../../use-local-data.ts";
import { useGenreName } from "../genres/genre-name.ts";
import { TextButton } from "../shell/form-controls.tsx";
import {
  cancelPick,
  type PickRequest,
  pickRequest,
  takePick,
} from "../shell/picker-handover.ts";
import { useHeld } from "../sync/held.ts";
import { editGenres } from "../you/open-you.ts";
import { NamePicker } from "./name-picker.tsx";
import { PlacePicker } from "./place-picker.tsx";
import { StatusList } from "./status-list.tsx";

/** The `/pick` routes: a place, genre, series, language or status for the opener. */
export function PickSheet() {
  const { request: token } = useLocalSearchParams<{ request: string }>();
  const [request] = useState(() => pickRequest(token));
  useEffect(() => () => cancelPick(token), [token]);
  const answer = (deliver: () => void) => {
    if (takePick(token)) deliver();
  };

  switch (request?.kind) {
    case "place":
      return <PlacePicker request={request} answer={answer} />;
    case "genre":
      return <GenrePicker request={request} answer={answer} />;
    case "series":
      return <SeriesPicker request={request} answer={answer} />;
    case "language":
      return <LanguagePicker request={request} answer={answer} />;
    case "status":
      return <StatusList request={request} answer={answer} />;
    default:
      return null;
  }
}

function GenrePicker({
  request,
  answer,
}: {
  request: PickRequest & { kind: "genre" };
  answer: (deliver: () => void) => void;
}) {
  const { t, i18n } = useTranslation("genres");
  const genreName = useGenreName();
  const collator = new Intl.Collator(i18n.resolvedLanguage);
  const { has } = useHeld();
  const options = useLocalData(listGenres)
    .filter(({ id }) => !has(`genre:${id}`))
    .map((genre) => ({
      value: genre.id,
      label: genreName(genre),
      count: genre.bookCount,
    }))
    .sort((a, b) => collator.compare(a.label, b.label));

  return (
    <NamePicker
      title={request.title}
      findLabel={t("find")}
      noneFoundLabel={t("noneFound")}
      allLabel={t("all")}
      noneLabel={t("none")}
      options={options}
      value={request.value ?? ""}
      onChoose={(id) => {
        answer(() => request.onPick(id || null));
        router.back();
      }}
      footer={<TextButton label={t("edit")} onPress={editGenres} />}
    />
  );
}

/** An existing series by its name, or one named here. */
function SeriesPicker({
  request,
  answer,
}: {
  request: PickRequest & { kind: "series" };
  answer: (deliver: () => void) => void;
}) {
  const { t } = useTranslation(["series", "books"]);
  const options = useLocalData(listSeries).map((series) => ({
    value: series.name,
    label: series.name,
    count: series.bookCount,
  }));

  return (
    <NamePicker
      title={request.title}
      findLabel={t("placeholder")}
      noneFoundLabel={t("noneFound")}
      allLabel={t("series")}
      noneLabel={t("books:details.none")}
      createLabel={(name) => t("create", { name })}
      options={options}
      value={request.value}
      onChoose={(name) => {
        answer(() => request.onPick(name));
        router.back();
      }}
    />
  );
}

function LanguagePicker({
  request,
  answer,
}: {
  request: PickRequest & { kind: "language" };
  answer: (deliver: () => void) => void;
}) {
  const { t, i18n } = useTranslation("books");
  const format = useFormat();
  const languages = useLocalData(listLanguages);
  const counts = new Map(languages.map((l) => [l.code, l.bookCount]));
  const options = languageOptions(
    [...counts.keys(), request.own, request.value].filter(Boolean),
    format.language,
    i18n.resolvedLanguage,
  ).map(({ code, label }) => ({
    value: code,
    label,
    count: counts.get(code) ?? 0,
  }));

  return (
    <NamePicker
      title={request.title}
      findLabel={t("form.languageFind")}
      noneFoundLabel={t("form.languageNoneFound")}
      allLabel={t("form.languageAll")}
      noneLabel={t("form.languageNone")}
      options={options}
      value={request.value}
      onChoose={(code) => {
        answer(() => request.onPick(code));
        router.back();
      }}
      footer={
        <TextButton
          label={t("form.languageOther")}
          onPress={() => {
            router.back();
            answer(request.onOther);
          }}
        />
      }
    />
  );
}
