import { useMutation } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Text } from "react-native";
import { Field, PrimaryButton, TextButton } from "../connect/form-controls.tsx";
import { callServer, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { RefusalText, SheetContent } from "../shell/sheet.tsx";
import { useServerReachable } from "../sync/refresh.ts";

/** A new password for another user, who is then signed out everywhere. */
export function ResetPasswordSheet() {
  const { id, name } = useLocalSearchParams<{ id: string; name: string }>();
  const { t } = useTranslation(["users", "common"]);
  const errorMessage = useErrorMessage();
  const reachable = useServerReachable();
  const [password, setPassword] = useState("");

  const reset = useMutation({
    mutationFn: () =>
      callServer((api) =>
        api.users[":id"].password.$post({
          param: { id },
          json: { password },
        }),
      ),
  });

  return (
    <SheetContent
      title={t("resetTitle", { name })}
      footer={
        reset.isSuccess ? (
          <PrimaryButton label={t("done")} onPress={() => router.back()} />
        ) : (
          <>
            {!reachable && <NeedsServerHint />}
            <RefusalText
              message={reset.error ? errorMessage(reset.error) : null}
            />
            <PrimaryButton
              label={t("common:form.save")}
              busy={reset.isPending}
              disabled={password.length < 8 || !reachable}
              onPress={() => reset.mutate()}
            />
            <TextButton
              label={t("common:form.cancel")}
              onPress={() => router.back()}
            />
          </>
        )
      }
    >
      {reset.isSuccess ? (
        <Text accessibilityRole="alert">{t("resetDone", { name })}</Text>
      ) : (
        <>
          <Text>{t("resetSignsOut", { name })}</Text>
          <Field
            label={t("newPassword")}
            hint={t("common:form.passwordHint")}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            maxLength={128}
            // It is somebody else's password: iOS must not offer to generate and
            // save one in the admin's keychain.
            autoComplete="off"
            autoFocus
          />
        </>
      )}
    </SheetContent>
  );
}
