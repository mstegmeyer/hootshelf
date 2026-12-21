import { localTimeZone } from "@hootshelf/core";
import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Copy, Download, Trash2, TriangleAlert, Upload } from "lucide-react";
import { type FormEvent, type ReactNode, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../../components/shell/page-header";
import { Button, buttonVariants } from "../../components/ui/button";
import { Field, FormError } from "../../components/ui/field";
import { useToast } from "../../components/ui/toast";
import { ApiError, api, unwrap } from "../../lib/api";
import { useDocumentTitle } from "../../lib/document-title";
import { useFormat } from "../../lib/format";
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
  const input = useRef<HTMLTextAreaElement>(null);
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
          <textarea
            ref={input}
            id={inputId}
            rows={1}
            readOnly
            value={origin}
            onFocus={(event) => event.currentTarget.select()}
            className="field-sizing-content min-h-10 min-w-0 flex-1 resize-none break-all rounded-lg border border-border bg-ground px-3 py-2 font-mono text-ink text-sm"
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
            href={api.export["library.csv"].$path({
              query: { timeZone: localTimeZone() },
            })}
            download
            className={buttonVariants({ variant: "secondary" })}
          >
            <Download aria-hidden size={16} />
            {t("export:library.download")}
          </a>
          <a
            href={api.export["reading.csv"].$path({
              query: { timeZone: localTimeZone() },
            })}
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

function OpdsAppPasswords() {
  const { t } = useTranslation("account");
  const { data: session } = useSuspenseQuery(sessionQuery);
  const queryClient = useQueryClient();
  const format = useFormat();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const addressId = useId();
  const secretId = useId();
  const addressInput = useRef<HTMLTextAreaElement>(null);
  const secretInput = useRef<HTMLInputElement>(null);
  const [createdSecret, setCreatedSecret] = useState<{
    name: string;
    secret: string;
  } | null>(null);

  const opdsUrl = `${window.location.origin}/opds`;

  const { data } = useQuery({
    queryKey: queryKeys.appPasswords,
    queryFn: () => unwrap(api.account["app-passwords"].$get()),
  });

  const create = useMutation({
    mutationFn: (name: string) =>
      unwrap(api.account["app-passwords"].$post({ json: { name } })),
    onSuccess: (result) => {
      setCreatedSecret({
        name: result.appPassword.name,
        secret: result.secret,
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.appPasswords });
    },
  });

  const revoke = useMutation({
    mutationFn: (id: string) =>
      unwrap(api.account["app-passwords"][":id"].$delete({ param: { id } })),
    onSuccess: () => {
      toast({ message: t("appPasswordRevoked") });
      queryClient.invalidateQueries({ queryKey: queryKeys.appPasswords });
    },
  });

  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(opdsUrl);
      toast({ message: t("opdsCopied") });
    } catch {
      addressInput.current?.select();
      toast({ message: t("phoneCopyFailed") });
    }
  };

  const copySecret = async () => {
    if (!createdSecret) return;
    try {
      await navigator.clipboard.writeText(createdSecret.secret);
      toast({ message: t("appPasswordCopied") });
    } catch {
      secretInput.current?.select();
      toast({ message: t("appPasswordCopyFailed") });
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const name = String(new FormData(form).get("name")).trim();
    if (!name) return;
    create.mutate(name, { onSuccess: () => form.reset() });
  };

  const items = data?.items ?? [];

  return (
    <Section title={t("opdsTitle")} intro={t("opdsIntro")}>
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={addressId}
          className="font-semibold text-[13px] leading-[18px]"
        >
          {t("opdsAddress")}
        </label>
        <div className="flex gap-2">
          <textarea
            ref={addressInput}
            id={addressId}
            rows={1}
            readOnly
            value={opdsUrl}
            onFocus={(event) => event.currentTarget.select()}
            className="field-sizing-content min-h-10 min-w-0 flex-1 resize-none break-all rounded-lg border border-border bg-ground px-3 py-2 font-mono text-ink text-sm"
          />
          <Button
            variant="secondary"
            onClick={copyAddress}
            className="shrink-0"
          >
            <Copy aria-hidden size={16} />
            {t("phoneCopy")}
          </Button>
        </div>
      </div>

      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field
          label={t("appPasswordName")}
          name="name"
          placeholder={t("appPasswordPlaceholder")}
          maxLength={100}
          pattern=".*\S.*"
          required
          onChange={() => create.reset()}
        />
        <FormError>
          {create.error ? errorMessage(create.error) : undefined}
        </FormError>
        <Button
          type="submit"
          disabled={create.isPending}
          className="self-start"
        >
          {t("appPasswordCreate")}
        </Button>
      </form>

      {createdSecret && (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-lg border border-border bg-ground p-3"
        >
          <p className="font-semibold text-sm">
            {t("appPasswordCreatedTitle")}: {createdSecret.name}
          </p>
          <p className="text-ink-muted text-sm">
            {t("appPasswordCreatedHint", {
              email: session?.user.email ?? "",
            })}
          </p>
          <div className="flex gap-2">
            <input
              ref={secretInput}
              id={secretId}
              aria-label={t("appPasswordCreatedTitle")}
              readOnly
              value={createdSecret.secret}
              onFocus={(event) => event.currentTarget.select()}
              className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 font-mono text-ink text-sm"
            />
            <Button
              variant="secondary"
              onClick={copySecret}
              className="shrink-0"
            >
              <Copy aria-hidden size={16} />
              {t("appPasswordCopy")}
            </Button>
          </div>
        </div>
      )}

      <FormError>
        {revoke.error ? errorMessage(revoke.error) : undefined}
      </FormError>

      {items.length === 0 ? (
        <p className="text-ink-muted text-sm">{t("appPasswordEmpty")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex items-center justify-between gap-3 px-3 py-2.5"
            >
              <div className="min-w-0">
                <p className="truncate font-medium text-sm">{item.name}</p>
                <p className="text-ink-muted text-xs">
                  {t("appPasswordCreatedAt", {
                    date: format.date(item.createdAt),
                  })}
                  {" · "}
                  {item.lastUsedAt
                    ? t("appPasswordLastUsed", {
                        date: format.date(item.lastUsedAt),
                      })
                    : t("appPasswordNeverUsed")}
                </p>
              </div>
              <Button
                variant="secondary"
                disabled={revoke.isPending}
                onClick={() => revoke.mutate(item.id)}
              >
                <Trash2 aria-hidden size={14} />
                {t("appPasswordRevoke")}
              </Button>
            </li>
          ))}
        </ul>
      )}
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
        <OpdsAppPasswords />
        <ImportAndExport />
        <PhoneApp />
      </div>
    </>
  );
}
