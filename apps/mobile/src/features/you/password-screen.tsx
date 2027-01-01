import { useMutation } from "@tanstack/react-query";
import { Stack, useNavigation } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { updateSession } from "../account/auth-call.ts";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { Field, PrimaryButton } from "../shell/form-controls.tsx";
import { FormCard, FormPage, Saved } from "../shell/form-page.tsx";
import { RefusalText } from "../shell/sheet.tsx";
import { SwitchSetting } from "../shell/switch-setting.tsx";
import { useServerReachable, useSyncState } from "../sync/refresh.ts";

/** Your password, which only the server keeps. */
export function PasswordScreen() {
  const { t } = useTranslation(["account", "common"]);
  const errorMessage = useErrorMessage();
  const reachable = useServerReachable();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const offersRevoke = useSyncState().revokeKeys;
  const [revokeKeys, setRevokeKeys] = useState(false);
  useStaysWhile(currentPassword !== "" || newPassword !== "");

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
    <>
      <Stack.Screen options={{ title: t("passwordTitle") }} />
      <FormPage>
        <FormCard intro={t("passwordIntro")}>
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
        {!reachable && <NeedsServerHint />}
      </FormPage>
    </>
  );
}

/** Keeps a swipe down, which is easily made by accident, from throwing away what is typed. */
function useStaysWhile(isTyped: boolean) {
  const sheet = useNavigation().getParent();
  useEffect(() => {
    sheet?.setOptions({ gestureEnabled: !isTyped });
    return () => sheet?.setOptions({ gestureEnabled: true });
  }, [sheet, isTyped]);
}
