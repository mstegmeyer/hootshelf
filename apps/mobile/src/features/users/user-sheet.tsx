import { useMutation, useQueryClient } from "@tanstack/react-query";
import { getRandomValues } from "expo-crypto";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { callServer, errorCode, useErrorMessage } from "../server/call.ts";
import { NeedsServerHint } from "../server/needs-server.tsx";
import { Field, PrimaryButton, TextButton } from "../shell/form-controls.tsx";
import { RefusalText, SheetContent } from "../shell/sheet.tsx";
import { useServerReachable } from "../sync/refresh.ts";
import { canAdd, newUser } from "./new-user.ts";
import { PasswordField, SignInDetailsSheet } from "./sign-in-details.tsx";

type NewUser = { name: string; email: string; password: string };

/** "Add a user": a member with a name and an email. */
export function UserSheet() {
  const { t } = useTranslation(["users", "common"]);
  const errorMessage = useErrorMessage();
  const reachable = useServerReachable();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [isChoosing, setIsChoosing] = useState(false);
  const [chosen, setChosen] = useState("");
  const typed = { name, email, chosen };

  const create = useMutation({
    mutationFn: (json: NewUser) =>
      callServer((api) => api.users.$post({ json })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
    // It holds the password, which is kept no longer than the sheet.
    gcTime: 0,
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

  const isTaken = create.error && errorCode(create.error) === "email_taken";

  return (
    <SheetContent
      title={t("addTitle")}
      footer={
        <>
          {!reachable && <NeedsServerHint />}
          <RefusalText
            message={
              create.error && !isTaken ? errorMessage(create.error) : null
            }
          />
          <PrimaryButton
            label={
              name.trim()
                ? t("addNamed", { name: name.trim() })
                : t("addSubmit")
            }
            busy={create.isPending}
            disabled={!canAdd(typed) || !reachable}
            onPress={() => {
              const user = newUser(typed, getRandomValues);
              if (user) create.mutate(user);
            }}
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
        onChangeText={(next) => {
          setEmail(next);
          if (isTaken) create.reset();
        }}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
      />
      <RefusalText message={isTaken ? t("emailInUse") : null} />
      {isChoosing ? (
        <PasswordField
          label={t("common:form.password")}
          value={chosen}
          onChangeText={setChosen}
          autoFocus
        />
      ) : (
        <TextButton
          label={t("choosePassword")}
          onPress={() => setIsChoosing(true)}
        />
      )}
    </SheetContent>
  );
}
