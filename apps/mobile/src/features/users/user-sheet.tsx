import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, PrimaryButton, TextButton } from "../connect/form-controls.tsx";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { RefusalText, SheetContent } from "../shell/sheet.tsx";
import { useServerReachable } from "../sync/refresh.ts";
import { PasswordField, SignInDetailsSheet } from "./sign-in-details.tsx";

type NewUser = { name: string; email: string; password: string };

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
    mutationFn: (json: NewUser) =>
      callServer((api) => api.users.$post({ json })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
  });

  const added = create.isSuccess ? create.variables : undefined;
  if (added) {
    return (
      <SignInDetailsSheet
        name={added.name}
        email={added.email}
        password={added.password}
        onDone={() => router.back()}
      />
    );
  }

  return (
    <SheetContent
      title={t("addTitle")}
      footer={
        <>
          {!reachable && <NeedsServerHint />}
          <RefusalText
            message={
              create.error
                ? errorCode(create.error) === "email_taken"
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
            onPress={() =>
              create.mutate({
                name: name.trim(),
                email: email.trim(),
                password,
              })
            }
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
      <PasswordField
        label={t("common:form.password")}
        value={password}
        onChangeText={setPassword}
      />
    </SheetContent>
  );
}
