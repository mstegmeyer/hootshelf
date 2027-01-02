import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppProviders } from "../../components/shell/app-shell";
import { Logo } from "../../components/shell/logo";
import { Button, buttonVariants } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { ToastViewport } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { useDocumentTitle } from "../../lib/document-title";
import { queryKeys } from "../../lib/query-keys";
import { sessionQuery } from "../../lib/session";
import { useErrorMessage } from "../../lib/use-error-message";
import { useFind } from "../find/use-find";
import { summaryQuery } from "../library/queries";
import { WaysToBegin } from "../library/ways-to-begin";
import { AuthForm, authInputClass } from "./auth-form";

let beginning = false;
/** Whether this window has just made the account; a reload forgets it. */
export const isBeginning = () => beginning;

export function SetupPage() {
  const { t } = useTranslation(["auth", "common"]);
  useDocumentTitle(t("setup.title"));
  const queryClient = useQueryClient();
  const [name, setName] = useState<string>();
  useEffect(() => {
    beginning = name !== undefined;
    return () => {
      beginning = false;
    };
  }, [name]);
  const errorMessage = useErrorMessage();

  const setup = useMutation({
    mutationFn: (json: { name: string; email: string; password: string }) =>
      unwrap(api.setup.$post({ json })),
    onSuccess: async (_, { name }) => {
      queryClient.removeQueries({ queryKey: queryKeys.instance });
      queryClient.removeQueries({ queryKey: queryKeys.session });
      await queryClient.ensureQueryData(sessionQuery);
      // Before the next render, which the window's first move must find.
      beginning = true;
      setName(name.trim().split(/\s+/)[0]);
    },
  });

  if (name !== undefined) {
    return (
      <AppProviders>
        <FirstBook name={name} />
      </AppProviders>
    );
  }

  return (
    <AuthForm
      title={t("setup.title")}
      intro={t("setup.intro")}
      submitLabel={t("setup.submit")}
      pending={setup.isPending}
      error={setup.error ? errorMessage(setup.error) : undefined}
      onSubmit={(data) =>
        setup.mutate({
          name: String(data.get("name")),
          email: String(data.get("email")),
          password: String(data.get("password")),
        })
      }
    >
      <Field
        label={t("common:form.name")}
        name="name"
        autoComplete="name"
        required
        className={authInputClass}
      />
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
        hint={t("common:form.passwordHint")}
        name="password"
        type="password"
        autoComplete="new-password"
        passwordrules="minlength: 8;"
        minLength={8}
        required
        className={authInputClass}
      />
    </AuthForm>
  );
}

function FirstBook({ name }: { name: string }) {
  const { t } = useTranslation(["auth", "find"]);
  const find = useFind();
  const hasBook = Boolean(useQuery(summaryQuery).data?.books);
  // The form that had the focus is gone.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  return (
    <main className="mx-auto flex min-h-dvh max-w-[688px] flex-col gap-8 px-6 pt-24 pb-9">
      <Logo />
      <h1
        ref={heading}
        tabIndex={-1}
        className="break-words font-serif text-page outline-none"
      >
        {t("setup.firstBook", { name })}
      </h1>
      <Button
        variant="secondary"
        size="big"
        onClick={() => find.open()}
        className="justify-start gap-2.5"
      >
        <Search aria-hidden size={20} />
        {t("find:title")}
      </Button>
      <WaysToBegin heading={false} />
      {hasBook ? (
        <Link to="/library" className={buttonVariants({ size: "big" })}>
          {t("setup.openLibrary")}
        </Link>
      ) : (
        <Link
          to="/today"
          className={buttonVariants({ variant: "ghost", size: "big" })}
        >
          {t("setup.later")}
        </Link>
      )}
      <ToastViewport />
    </main>
  );
}
