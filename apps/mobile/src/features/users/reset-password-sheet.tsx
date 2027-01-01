import { useMutation } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Text } from "react-native";
import { callServer, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { PrimaryButton, TextButton } from "../shell/form-controls.tsx";
import { RefusalText, SheetContent } from "../shell/sheet.tsx";
import { SwitchSetting } from "../shell/switch-setting.tsx";
import { useServerReachable, useSyncState } from "../sync/refresh.ts";
import { type ListedUser, useListedUser } from "./listed-user.ts";
import { PasswordField, SignInDetailsSheet } from "./sign-in-details.tsx";

/** A new password for another user, who is then signed out everywhere. */
export function ResetPasswordSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const user = useListedUser(id);
  return user ? <ResetPassword user={user} /> : null;
}

function ResetPassword({ user: { id, name, email } }: { user: ListedUser }) {
  const { t } = useTranslation(["users", "common"]);
  const errorMessage = useErrorMessage();
  const reachable = useServerReachable();
  const [password, setPassword] = useState("");
  const offersRevoke = useSyncState().revokeKeys;
  const [revokeKeys, setRevokeKeys] = useState(false);

  const reset = useMutation({
    mutationFn: (nextPassword: string) =>
      callServer((api) =>
        api.users[":id"].password.$put({
          param: { id },
          json: { password: nextPassword, revokeKeys },
        }),
      ),
    // It holds the password, which is kept no longer than the sheet.
    gcTime: 0,
  });

  if (reset.isSuccess) {
    return (
      <SignInDetailsSheet
        name={name}
        email={email}
        password={reset.variables}
        notice={t("resetDone", { name })}
        onDone={() => router.back()}
      />
    );
  }

  return (
    <SheetContent
      title={t("resetTitle", { name })}
      footer={
        <>
          {!reachable && <NeedsServerHint />}
          <RefusalText
            message={reset.error ? errorMessage(reset.error) : null}
          />
          <PrimaryButton
            label={t("common:form.save")}
            busy={reset.isPending}
            disabled={password.length < 8 || !reachable}
            onPress={() => reset.mutate(password)}
          />
          <TextButton
            label={t("common:form.cancel")}
            onPress={() => router.back()}
          />
        </>
      }
    >
      <Text>{t("resetSignsOut", { name })}</Text>
      <PasswordField
        label={t("newPassword")}
        value={password}
        onChangeText={setPassword}
        autoFocus
      />
      {offersRevoke && (
        <SwitchSetting
          title={t("revokeKeys")}
          hint={t("revokeKeysHint")}
          value={revokeKeys}
          onChange={setRevokeKeys}
        />
      )}
    </SheetContent>
  );
}
