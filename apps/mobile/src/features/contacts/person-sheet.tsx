import { useMutation } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { listContacts } from "../../data/contacts.ts";
import { useLocalData } from "../../use-local-data.ts";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { Field, PrimaryButton, TextButton } from "../shell/form-controls.tsx";
import { useCloseWhileOpen } from "../shell/only-while-open.ts";
import { RefusalText, SheetContent } from "../shell/sheet.tsx";
import { refresh, useServerReachable } from "../sync/refresh.ts";

/** "Add a person", or with `id` "Rename", as the web's name dialog. */
export function PersonSheet() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t } = useTranslation(["contacts", "common"]);
  const errorMessage = useErrorMessage();
  const reachable = useServerReachable();
  const person = useLocalData((db) =>
    listContacts(db).find((contact) => contact.id === id),
  );
  const [name, setName] = useState(person?.name ?? "");

  const close = useCloseWhileOpen();
  const save = useMutation({
    mutationFn: async () => {
      if (id) {
        await callServer((api) =>
          api.contacts[":id"].$patch({ param: { id }, json: { name } }),
        );
      } else {
        await callServer((api) => api.contacts.$post({ json: { name } }));
      }
      await refresh();
    },
    onSuccess: close,
  });

  return (
    <SheetContent
      title={id ? t("renameTitle", { name: person?.name ?? "" }) : t("add")}
      footer={
        <>
          {!reachable && <NeedsServerHint />}
          <RefusalText
            message={
              save.error
                ? errorCode(save.error) === "contact_exists"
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
        hint={id ? undefined : t("explain")}
        value={name}
        onChangeText={setName}
        maxLength={100}
        autoComplete="off"
        autoFocus
      />
    </SheetContent>
  );
}
