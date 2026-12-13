import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Field } from "../../components/ui/field";
import { ApiError, api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import { instanceQuery } from "../../lib/session";
import { DemoAccounts } from "../demo/demo-accounts";
import { AuthForm, authInputClass } from "./auth-form";

export function LoginPage() {
  const { t } = useTranslation(["auth", "common"]);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: instance } = useQuery(instanceQuery);

  const signIn = useMutation({
    mutationFn: async (credentials: { email: string; password: string }) => {
      try {
        await unwrap(api.session.$post({ json: credentials }));
      } catch (error) {
        throw new Error(
          error instanceof ApiError && error.code === "invalid_credentials"
            ? t("login.invalid")
            : t("common:errors.generic"),
        );
      }
    },
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: queryKeys.session });
      await navigate({ to: "/library" });
    },
  });

  return (
    <AuthForm
      title={t("login.title")}
      intro={t("login.intro")}
      submitLabel={t("login.submit")}
      pending={signIn.isPending}
      error={signIn.error?.message}
      footer={
        instance?.demo && (
          <DemoAccounts
            demo={instance.demo}
            disabled={signIn.isPending}
            onSignIn={(email, password) => signIn.mutate({ email, password })}
          />
        )
      }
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
