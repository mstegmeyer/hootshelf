import { useMutation } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { useSession } from "../session/session.ts";
import { Field, PrimaryButton } from "../shell/form-controls.tsx";
import { FormCard, FormPage, Saved } from "../shell/form-page.tsx";
import { RefusalText } from "../shell/sheet.tsx";
import { SwitchSetting } from "../shell/switch-setting.tsx";
import { useServerReachable, useSyncState } from "../sync/refresh.ts";
import { updateSession } from "./auth-call.ts";

/** Your name and password, as the web's account page. */
export function AccountScreen() {
  const { t } = useTranslation("account");
  const reachable = useServerReachable();

  return (
    <>
      <Stack.Screen options={{ title: t("title") }} />
      <FormPage>
        <NameCard reachable={reachable} />
        <PasswordCard reachable={reachable} />
        {!reachable && <NeedsServerHint />}
      </FormPage>
    </>
  );
}

function NameCard({ reachable }: { reachable: boolean }) {
  const { t } = useTranslation(["account", "common"]);
  const errorMessage = useErrorMessage();
  const current = useSession().user?.name ?? "";
  const [name, setName] = useState(current);

  const rename = useMutation({
    mutationFn: async (next: string) => {
      await callServer((api) => api.account.$patch({ json: { name: next } }));
      updateSession({ name: next });
    },
  });

  return (
    <FormCard title={t("nameTitle")}>
      <Field
        label={t("common:form.name")}
        value={name}
        onChangeText={(value) => {
          setName(value);
          rename.reset();
        }}
        maxLength={100}
        autoComplete="name"
      />
      <RefusalText message={rename.error ? errorMessage(rename.error) : null} />
      {rename.isSuccess && <Saved text={t("nameSaved")} />}
      <PrimaryButton
        label={t("common:form.save")}
        busy={rename.isPending}
        disabled={!name.trim() || !reachable}
        onPress={() => rename.mutate(name.trim())}
      />
    </FormCard>
  );
}

function PasswordCard({ reachable }: { reachable: boolean }) {
  const { t } = useTranslation(["account", "common"]);
  const errorMessage = useErrorMessage();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const offersRevoke = useSyncState().revokeKeys;
  const [revokeKeys, setRevokeKeys] = useState(false);

  const change = useMutation({
    mutationFn: async () => {
      // Changing the password ends the other sessions; the server answers
      // with the token of a fresh one for this phone.
      const { token } = await callServer((api) =>
        api.account.password.$put({
          json: { currentPassword, newPassword, revokeKeys, token: true },
        }),
      );
      updateSession({ token });
    },
    onSuccess: () => {
      setCurrentPassword("");
      setNewPassword("");
      setRevokeKeys(false);
    },
  });

  return (
    <FormCard title={t("passwordTitle")} intro={t("passwordIntro")}>
      <Field
        label={t("currentPassword")}
        value={currentPassword}
        onChangeText={(value) => {
          setCurrentPassword(value);
          change.reset();
        }}
        secureTextEntry
        textContentType="password"
        autoComplete="current-password"
      />
      <Field
        label={t("newPassword")}
        hint={t("common:form.passwordHint")}
        value={newPassword}
        onChangeText={(value) => {
          setNewPassword(value);
          change.reset();
        }}
        secureTextEntry
        maxLength={128}
        textContentType="newPassword"
        autoComplete="new-password"
      />
      {offersRevoke && (
        <SwitchSetting
          title={t("revokeKeys")}
          hint={t("revokeKeysHint")}
          value={revokeKeys}
          onChange={(next) => {
            setRevokeKeys(next);
            change.reset();
          }}
        />
      )}
      <RefusalText
        message={
          change.error
            ? errorCode(change.error) === "wrong_password"
              ? t("wrongPassword")
              : errorMessage(change.error)
            : null
        }
      />
      {change.isSuccess && <Saved text={t("passwordSaved")} />}
      <PrimaryButton
        label={t("common:form.save")}
        busy={change.isPending}
        disabled={!currentPassword || newPassword.length < 8 || !reachable}
        onPress={() => change.mutate()}
      />
    </FormCard>
  );
}
