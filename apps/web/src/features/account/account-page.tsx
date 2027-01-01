import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { type FormEvent, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { Field, FormError } from "../../components/ui/field";
import { Segmented } from "../../components/ui/segmented";
import { ApiError, api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import { sessionQuery } from "../../lib/session";
import {
  saveTheme,
  storedTheme,
  subscribeTheme,
  themeChoices,
} from "../../lib/theme";
import { useErrorMessage } from "../../lib/use-error-message";
import { AutoField } from "../settings/auto-field";
import { SettingRow } from "../settings/setting-row";
import { useSettingsTitle } from "../settings/settings-title";
import { RevokeKeysSwitch } from "../users/revoke-keys-switch";
import { LanguageForm } from "./language-form";
import { Section } from "./section";

function Name() {
  const { t } = useTranslation(["account", "common"]);
  const { data: session } = useSuspenseQuery(sessionQuery);
  const queryClient = useQueryClient();

  return (
    <AutoField
      anchor="name"
      label={t("common:form.name")}
      hint={t("nameHint")}
      autoComplete="name"
      maxLength={100}
      value={session?.user.name ?? ""}
      save={async (name, init) => {
        if (!name) throw new EmptyName();
        await unwrap(api.account.$patch({ json: { name } }, { init }));
        void queryClient.invalidateQueries({ queryKey: queryKeys.session });
      }}
      errorMessage={(error) =>
        error instanceof EmptyName ? t("nameEmpty") : undefined
      }
    />
  );
}

class EmptyName extends Error {}

function Appearance() {
  const { t } = useTranslation(["account", "common"]);
  const theme = useSyncExternalStore(subscribeTheme, () => storedTheme());
  return (
    <SettingRow
      anchor="appearance"
      title={t("common:account.appearance")}
      hint={t("appearanceHint")}
    >
      {() => (
        <Segmented
          kind="choice"
          name="appearance"
          label={t("common:account.appearance")}
          className="flex"
          itemClassName="flex items-center justify-center px-3.5"
          value={theme}
          onChange={saveTheme}
          items={themeChoices.map((choice) => ({
            value: choice,
            label: t(
              choice === "auto"
                ? "common:account.appearanceAuto"
                : choice === "light"
                  ? "common:account.appearanceLight"
                  : "common:account.appearanceDark",
            ),
          }))}
        />
      )}
    </SettingRow>
  );
}

function Password() {
  const [isOpen, setOpen] = useState(false);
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
    <Section
      anchor="password"
      title={t("passwordTitle")}
      intro={t("passwordIntro")}
    >
      <SettingRow
        title={t("passwordChoose")}
        hint={t("common:form.passwordHint")}
      >
        {() => (
          <Button
            variant="secondary"
            aria-expanded={isOpen}
            onClick={() => {
              setOpen(!isOpen);
              change.reset();
            }}
          >
            <Lock aria-hidden size={16} />
            {t("passwordChange")}
          </Button>
        )}
      </SettingRow>
      <form hidden={!isOpen} onSubmit={submit} className="flex flex-col gap-4">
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
        {change.isSuccess && (
          <p role="status" className="text-sm">
            {t("passwordSaved")}
          </p>
        )}
        <Button type="submit" pending={change.isPending} className="self-start">
          {t("common:form.save")}
        </Button>
      </form>
    </Section>
  );
}

export function AccountPage() {
  const { t } = useTranslation(["account", "settings"]);
  const { data: session } = useSuspenseQuery(sessionQuery);
  useSettingsTitle(t("settings:pages.you.title"));
  return (
    <>
      <Section
        title={t("youTitle")}
        intro={t("youIntro", { email: session?.user.email })}
      >
        <div>
          <Name />
          <LanguageForm />
          <Appearance />
        </div>
      </Section>
      <Password />
    </>
  );
}
