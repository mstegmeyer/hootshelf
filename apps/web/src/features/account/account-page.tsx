import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Copy, Download, TriangleAlert, Upload } from "lucide-react";
import { type FormEvent, type ReactNode, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../../components/shell/page-header";
import { Button, buttonVariants } from "../../components/ui/button";
import { Field, FormError } from "../../components/ui/field";
import { useToast } from "../../components/ui/toast";
import { ApiError, api, unwrap } from "../../lib/api";
import { useDocumentTitle } from "../../lib/document-title";
import { queryKeys } from "../../lib/query-keys";
import { sessionQuery } from "../../lib/session";
import { useErrorMessage } from "../../lib/use-error-message";
import {
  appStoreUrl,
  connectLink,
  isLocalOnlyHost,
  phoneAppSectionId,
  playStoreUrl,
} from "./phone-app";
import { QrCode } from "./qr-code";

function Section({
  title,
  intro,
  anchor,
  children,
}: {
  title: string;
  intro?: string;
  /** The section's `id`, for links to it. */
  anchor?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      id={anchor}
      aria-labelledby={id}
      className="flex scroll-mt-6 flex-col gap-4 rounded-xl border border-border bg-surface p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 id={id} className="font-semibold font-serif text-[22px] leading-7">
          {title}
        </h2>
        {intro && <p className="text-ink-muted text-sm">{intro}</p>}
      </div>
      {children}
    </section>
  );
}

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
  const change = useMutation({
    mutationFn: (input: { currentPassword: string; newPassword: string }) =>
      unwrap(api.account.password.$put({ json: input })),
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
      },
      { onSuccess: () => form.reset() },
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

const storeLinks = [
  { key: "appStore", url: appStoreUrl },
  { key: "playStore", url: playStoreUrl },
] as const;

/** What to type into the phone app's connect screen to reach this server. */
function PhoneApp() {
  const { t } = useTranslation("account");
  const { data: session } = useSuspenseQuery(sessionQuery);
  const toast = useToast();
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const { origin, hostname } = window.location;
  const stores = storeLinks.filter(
    (link): link is { key: typeof link.key; url: string } => link.url !== null,
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(origin);
      toast({ message: t("phoneCopied") });
    } catch {
      // No clipboard outside a secure context, such as plain http on the LAN.
      input.current?.select();
      toast({ message: t("phoneCopyFailed") });
    }
  };

  return (
    <Section
      title={t("phoneTitle")}
      intro={t("phoneIntro")}
      anchor={phoneAppSectionId}
    >
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={inputId}
          className="font-semibold text-[13px] leading-[18px]"
        >
          {t("phoneAddress")}
        </label>
        <div className="flex gap-2">
          <input
            ref={input}
            id={inputId}
            readOnly
            value={origin}
            onFocus={(event) => event.currentTarget.select()}
            className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-ground px-3 font-mono text-ink text-sm"
          />
          <Button variant="secondary" onClick={copy} className="shrink-0">
            <Copy aria-hidden size={16} />
            {t("phoneCopy")}
          </Button>
        </div>
      </div>
      {isLocalOnlyHost(hostname) && (
        <p className="flex gap-2 rounded-lg bg-lent-tint p-3 text-lent text-sm">
          <TriangleAlert aria-hidden size={18} className="mt-px shrink-0" />
          {t("phoneLocalOnly")}
        </p>
      )}
      {session && (
        <p className="text-sm">
          {t("phoneSignIn", { email: session.user.email })}
        </p>
      )}
      {session && !isLocalOnlyHost(hostname) && (
        <div className="flex flex-col items-start gap-2">
          <QrCode
            value={connectLink(origin, session.user.email)}
            label={t("phoneQr")}
            className="size-44 rounded-lg border border-border bg-white p-2"
          />
          <p className="text-ink-muted text-sm">{t("phoneQrHint")}</p>
        </div>
      )}
      {stores.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {stores.map(({ key, url }) => (
            <li key={key}>
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-sm"
              >
                {t(key)}
              </a>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function ImportAndExport() {
  const { t } = useTranslation(["account", "export"]);
  return (
    <Section title={t("dataTitle")}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h3 className="font-semibold text-base text-ink">
            {t("readingImportTitle")}
          </h3>
          <p className="text-ink-muted text-sm">{t("readingImportIntro")}</p>
        </div>
        <Link
          to="/reading-import"
          className={buttonVariants({
            variant: "secondary",
            className: "self-start",
          })}
        >
          <Upload aria-hidden size={16} />
          {t("readingImportAction")}
        </Link>
      </div>
      <div className="flex flex-col gap-3 border-border border-t pt-4">
        <div className="flex flex-col gap-1">
          <h3 className="font-semibold text-base text-ink">
            {t("export:title")}
          </h3>
          <p className="text-ink-muted text-sm">{t("export:description")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="/api/v1/export/library.csv"
            download
            className={buttonVariants({ variant: "secondary" })}
          >
            <Download aria-hidden size={16} />
            {t("export:library.download")}
          </a>
          <a
            href="/api/v1/export/reading.csv"
            download
            className={buttonVariants({ variant: "secondary" })}
          >
            <Download aria-hidden size={16} />
            {t("export:reading.download")}
          </a>
        </div>
      </div>
    </Section>
  );
}

export function AccountPage() {
  const { t } = useTranslation("account");
  useDocumentTitle(t("title"));
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <NameForm />
        <PasswordForm />
        <ImportAndExport />
        <PhoneApp />
      </div>
    </>
  );
}
