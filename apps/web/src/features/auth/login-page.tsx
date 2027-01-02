import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Field } from "../../components/ui/field";
import { ApiError, api, unwrap } from "../../lib/api";
import { useDocumentTitle } from "../../lib/document-title";
import { queryKeys } from "../../lib/query-keys";
import { instanceQuery } from "../../lib/session";
import { useErrorMessage } from "../../lib/use-error-message";
import { DemoAccounts } from "../demo/demo-accounts";
import { AuthForm, authInputClass } from "./auth-form";

export function LoginPage() {
  const { t } = useTranslation(["auth", "common"]);
  useDocumentTitle(t("login.title"));
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { redirect: redirectTo } = useSearch({ from: "/login" });
  const errorMessage = useErrorMessage();
  const { data: instance } = useQuery(instanceQuery);

  const signIn = useMutation({
    mutationFn: ({
      email,
      password,
    }: {
      email: string;
      password: string;
      asDemo?: boolean;
    }) => unwrap(api.session.$post({ json: { email, password } })),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: queryKeys.session });
      if (redirectTo) {
        await navigate({ href: redirectTo });
      } else {
        await navigate({ to: "/library" });
      }
    },
  });

  const error = signIn.error
    ? signIn.error instanceof ApiError &&
      signIn.error.code === "invalid_credentials"
      ? t("login.invalid")
      : errorMessage(signIn.error)
    : undefined;
  const asDemo = signIn.variables?.asDemo;

  return (
    <AuthForm
      title={t("login.title")}
      intro={t("login.intro")}
      submitLabel={t("login.submit")}
      pending={signIn.isPending && !asDemo}
      blocked={signIn.isPending}
      error={asDemo ? undefined : error}
      before={
        instance?.demo && (
          <DemoAccounts
            demo={instance.demo}
            pending={
              signIn.isPending && asDemo ? signIn.variables.email : undefined
            }
            blocked={signIn.isPending}
            error={asDemo ? error : undefined}
            onSignIn={(email, password) =>
              signIn.mutate({ email, password, asDemo: true })
            }
          />
        )
      }
      // A household server sends no emails: an admin resets passwords.
      footer={<p className="text-ink-muted text-sm">{t("login.forgot")}</p>}
      onSubmit={(data) =>
        signIn.mutate({
          email: String(data.get("email")),
          password: String(data.get("password")),
        })
      }
    >
      <Field
        label={t("common:form.email")}
        name="email"
        type="email"
        autoComplete="username"
        required
        className={authInputClass}
      />
      <Field
        label={t("common:form.password")}
        name="password"
        type="password"
        autoComplete="current-password"
        required
        className={authInputClass}
      />
    </AuthForm>
  );
}
