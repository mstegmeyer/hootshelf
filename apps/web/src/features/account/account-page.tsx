import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../../components/shell/page-header";
import { Button } from "../../components/ui/button";
import { Field, FormError } from "../../components/ui/field";
import { ApiError, api, unwrap } from "../../lib/api";
import { useDocumentTitle } from "../../lib/document-title";
import { queryKeys } from "../../lib/query-keys";
import { sessionQuery } from "../../lib/session";
import { useErrorMessage } from "../../lib/use-error-message";
import { RevokeKeysSwitch } from "../users/revoke-keys-switch";
import { LanguageForm } from "./language-form";
import { Section } from "./section";

function Saved({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="text-sm">
      {children}
    </p>
  );
}

function NameForm() {
  const { t } = useTranslation(["account", "common"]);
  const { data: session } = useSuspenseQuery(sessionQuery);
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const rename = useMutation({
    mutationFn: (name: string) =>
      unwrap(api.account.$patch({ json: { name } })),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.session }),
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name"));
    rename.mutate(name.trim());
  };

  return (
    <Section title={t("nameTitle")}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field
          label={t("common:form.name")}
          name="name"
          autoComplete="name"
          defaultValue={session?.user.name}
          maxLength={100}
          pattern=".*\S.*"
          required
          onChange={() => rename.reset()}
        />
        <FormError>
          {rename.error ? errorMessage(rename.error) : undefined}
        </FormError>
        {rename.isSuccess && <Saved>{t("nameSaved")}</Saved>}
        <Button
          type="submit"
          disabled={rename.isPending}
          className="self-start"
        >
          {t("common:form.save")}
        </Button>
      </form>
    </Section>
  );
}

function PasswordForm() {
  const { t } = useTranslation(["account", "common"]);
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const [revokeKeys, setRevokeKeys] = useState(false);
  const change = useMutation({
    mutationFn: (input: {
      currentPassword: string;
      newPassword: string;
      revokeKeys: boolean;
    }) => unwrap(api.account.password.$put({ json: input })),
    onSuccess: (_, { revokeKeys }) => {
      if (!revokeKeys) return;
      queryClient.invalidateQueries({ queryKey: queryKeys.apiKeys });
      queryClient.invalidateQueries({ queryKey: queryKeys.appPasswords });
    },
  });
  const error = change.error
    ? change.error instanceof ApiError && change.error.code === "wrong_password"
      ? t("wrongPassword")
      : errorMessage(change.error)
    : undefined;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    change.mutate(
      {
        currentPassword: String(data.get("currentPassword")),
        newPassword: String(data.get("newPassword")),
        revokeKeys,
      },
      {
        onSuccess: () => {
          form.reset();
          setRevokeKeys(false);
        },
      },
    );
  };

  return (
    <Section title={t("passwordTitle")} intro={t("passwordIntro")}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field
          label={t("currentPassword")}
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
        />
        <Field
          label={t("newPassword")}
          hint={t("common:form.passwordHint")}
          name="newPassword"
          type="password"
          autoComplete="new-password"
          passwordrules="minlength: 8; maxlength: 128;"
          minLength={8}
          maxLength={128}
          required
        />
        <RevokeKeysSwitch
          label={t("revokeKeys")}
          hint={t("revokeKeysHint")}
          checked={revokeKeys}
          onCheckedChange={setRevokeKeys}
        />
        <FormError>{error}</FormError>
        {change.isSuccess && <Saved>{t("passwordSaved")}</Saved>}
        <Button
          type="submit"
          disabled={change.isPending}
          className="self-start"
        >
          {t("common:form.save")}
        </Button>
      </form>
    </Section>
  );
}

export function AccountPage() {
  const { t } = useTranslation("account");
  useDocumentTitle(t("title"));
  return (
    <>
      <PageHeader title={t("title")} />
      <div className="flex max-w-2xl flex-col gap-5">
        <NameForm />
        <LanguageForm />
        <PasswordForm />
      </div>
    </>
  );
}
