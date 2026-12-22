import { useMutation } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { listGenres } from "../../data/genres.ts";
import { useLocalData } from "../../use-local-data.ts";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { Field, PrimaryButton, TextButton } from "../shell/form-controls.tsx";
import { useCloseWhileOpen } from "../shell/only-while-open.ts";
import { RefusalText, SheetContent } from "../shell/sheet.tsx";
import { refresh, useServerReachable } from "../sync/refresh.ts";
import { useGenreName } from "./genre-name.ts";

/** "Add a genre", or with `id` "Rename". */
export function GenreSheet() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t } = useTranslation(["genres", "common"]);
  const errorMessage = useErrorMessage();
  const reachable = useServerReachable();
  const genreName = useGenreName();
  const genre = useLocalData((db) =>
    listGenres(db).find((other) => other.id === id),
  );
  const label = genre ? genreName(genre) : "";
  const [name, setName] = useState(label);

  const close = useCloseWhileOpen();
  const save = useMutation({
    mutationFn: async () => {
      if (id) {
        await callServer((api) =>
          api.genres[":id"].$patch({ param: { id }, json: { name } }),
        );
      } else {
        await callServer((api) => api.genres.$post({ json: { name } }));
      }
      await refresh();
    },
    onSuccess: close,
  });

  return (
    <SheetContent
      title={id ? t("renameTitle", { name: label }) : t("addTitle")}
      footer={
        <>
          {!reachable && <NeedsServerHint />}
          <RefusalText
            message={
              save.error
                ? errorCode(save.error) === "genre_exists"
                  ? t("exists")
                  : errorMessage(save.error)
                : null
            }
          />
          <PrimaryButton
            label={id ? t("save") : t("addSubmit")}
            busy={save.isPending}
            disabled={!name.trim() || !reachable}
            onPress={() => save.mutate()}
          />
          <TextButton
            label={t("common:form.cancel")}
            onPress={() => router.back()}
          />
        </>
      }
    >
      <Field
        label={t("name")}
        value={name}
        onChangeText={setName}
        maxLength={100}
        autoComplete="off"
        autoFocus
      />
    </SheetContent>
  );
}
