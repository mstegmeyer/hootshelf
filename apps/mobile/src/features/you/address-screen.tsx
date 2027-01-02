import { useMutation } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { serverOrigin } from "../../data/server-address.ts";
import { PlainHttpNote } from "../connect/plain-http-note.tsx";
import {
  checkTimeoutSeconds,
  type VerifySameServerResult,
  verifySameServer,
} from "../connect/server.ts";
import { changeServer, getSession, useSession } from "../session/session.ts";
import { Field, PrimaryButton } from "../shell/form-controls.tsx";
import { FormCard, FormPage, Saved } from "../shell/form-page.tsx";
import { RefusalText } from "../shell/sheet.tsx";
import { refresh } from "../sync/refresh.ts";

/** The address of the server that the phone is signed in to, for one that has moved. */
export function AddressScreen() {
  const { t } = useTranslation(["server", "you", "connect", "common"]);
  const current = useSession().server ?? "";
  const [address, setAddress] = useState(current);

  const trimmed = address.trim();
  const unchanged =
    trimmed === "" || serverOrigin(trimmed) === serverOrigin(current);

  const save = useMutation({
    mutationFn: async (next: string): Promise<VerifySameServerResult> => {
      const { token, user } = getSession();
      const result = await verifySameServer(next, token, user?.id ?? null);
      const active = getSession();
      if (result.ok && active.token === token && active.user?.id === user?.id) {
        changeServer(result.origin);
        setAddress(result.origin);
        void refresh();
      }
      return result;
    },
  });

  const failure = save.data && !save.data.ok ? save.data : null;
  const refusal = failure
    ? failure.problem === "expired"
      ? t("expired")
      : failure.problem === "differentServer"
        ? t("differentServer")
        : failure.problem === "needsSetup"
          ? t("needsSetup")
          : failure.problem === "unreachable"
            ? `${t("connect:problems.unreachable")}\n${
                failure.reason ??
                t("connect:problems.noAnswer", { seconds: checkTimeoutSeconds })
              }`
            : t(`connect:problems.${failure.problem}`)
    : null;

  const submit = () => {
    if (!unchanged && !save.isPending) save.mutate(trimmed);
  };

  return (
    <>
      <Stack.Screen options={{ title: t("you:about.address") }} />
      <FormPage>
        <FormCard intro={t("intro")}>
          <Field
            label={t("connect:address")}
            value={address}
            onChangeText={(value) => {
              setAddress(value);
              save.reset();
            }}
            placeholder={t("connect:addressPlaceholder")}
            editable={!save.isPending}
            keyboardType="url"
            textContentType="URL"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="done"
            onSubmitEditing={submit}
          />
          <PlainHttpNote origin={current} />
          <RefusalText message={refusal} />
          {save.data?.ok && <Saved text={t("saved")} />}
          <PrimaryButton
            label={t("common:form.save")}
            busy={save.isPending}
            disabled={unchanged}
            onPress={submit}
          />
        </FormCard>
      </FormPage>
    </>
  );
}
