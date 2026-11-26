import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, PrimaryButton, TextButton } from "../connect/form-controls.tsx";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { RefusalText, SheetContent } from "../shell/sheet.tsx";
import { useServerReachable } from "../sync/refresh.ts";

/** "Add a user": a member with a name, an email and a first password. */
export function UserSheet() {
  const { t } = useTranslation(["users", "common"]);
  const errorMessage = useErrorMessage();
  const reachable = useServerReachable();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const create = useMutation({
    mutationFn: () =>
      callServer((api) => api.users.$post({ json: { name, email, password } })),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      router.back();
    },
  });

  return (
    <SheetContent
      title={t("addTitle")}
      footer={
        <>
          {!reachable && <NeedsServerHint />}
          <RefusalText
            message={
              create.error
                ? errorCode(create.error) === "conflict"
                  ? t("emailTaken")
                  : errorMessage(create.error)
                : null
            }
          />
          <PrimaryButton
            label={t("addSubmit")}
            busy={create.isPending}
            disabled={
              !name.trim() || !email.trim() || password.length < 8 || !reachable
            }
            onPress={() => create.mutate()}
          />
          <TextButton
            label={t("common:form.cancel")}
            onPress={() => router.back()}
          />
        </>
      }
    >
      <Field
        label={t("common:form.name")}
        value={name}
        onChangeText={setName}
        maxLength={100}
        autoComplete="off"
        autoFocus
      />
      <Field
        label={t("common:form.email")}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
      />
      <Field
        label={t("common:form.password")}
        hint={t("common:form.passwordHint")}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        maxLength={128}
        // It is somebody else's password: iOS must not offer to generate and
        // save one in the admin's keychain.
        autoComplete="off"
      />
    </SheetContent>
  );
}
