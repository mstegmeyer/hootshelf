import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { ChevronDown, ChevronUp, Copy, Trash2 } from "lucide-react";
import { type FormEvent, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { Field, FormError } from "../../components/ui/field";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { queryKeys } from "../../lib/query-keys";
import { sessionQuery } from "../../lib/session";
import { useErrorMessage } from "../../lib/use-error-message";
import { KoreaderSetup, koreaderSetupId } from "./koreader-setup";
import { Section } from "./section";

const helpUrl =
  "https://github.com/mstegmeyer/hootshelf/wiki/E-readers-and-OPDS";

const headingClass = "font-semibold text-base text-ink";

/** An address of this server to type into an e-reader. */
function Address({
  name,
  value,
  copied,
}: {
  /** What the address is, for screen readers: the label only says "Address". */
  name: string;
  value: string;
  copied: string;
}) {
  const { t } = useTranslation("account");
  const toast = useToast();
  const id = useId();
  const input = useRef<HTMLTextAreaElement>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      toast({ message: copied });
    } catch {
      input.current?.select();
      toast({ message: t("phoneCopyFailed") });
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-semibold text-[13px] leading-[18px]">
        {t("addressLabel")}
      </label>
      <div className="flex gap-2">
        <textarea
          ref={input}
          id={id}
          aria-label={name}
          rows={1}
          readOnly
          value={value}
          onFocus={(event) => event.currentTarget.select()}
          className="field-sizing-content min-h-10 min-w-0 flex-1 resize-none break-all rounded-lg border border-border bg-ground px-3 py-2 font-mono text-ink text-sm"
        />
        <Button variant="secondary" onClick={copy} className="shrink-0">
          <Copy aria-hidden size={16} />
          {t("phoneCopy")}
        </Button>
      </div>
    </div>
  );
}

/**
 * The one time a password is shown: in groups of four that only the layout
 * makes, so copying it takes no spaces.
 */
function NewPassword({
  name,
  secret,
  onSetUp,
}: {
  name: string;
  secret: string;
  onSetUp: () => void;
}) {
  const { t } = useTranslation("account");
  const toast = useToast();
  const shown = useRef<HTMLElement>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(secret);
      toast({ message: t("appPasswordCopied") });
    } catch {
      if (shown.current) {
        window.getSelection()?.selectAllChildren(shown.current);
      }
      toast({ message: t("appPasswordCopyFailed") });
    }
  };

  return (
    <div
      role="status"
      className="flex flex-col gap-2 rounded-lg border border-border bg-ground p-3"
    >
      <p className="font-semibold text-sm">
        {t("appPasswordCreatedTitle")}: {name}
      </p>
      <div className="flex flex-wrap gap-2">
        <code
          ref={shown}
          className="min-w-0 flex-[1_1_20rem] select-all rounded-lg border border-border bg-surface px-3 py-1.5 font-mono text-[19px] text-ink leading-7"
        >
          {secret.match(/.{1,4}/g)?.map((group, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the groups never move
            <span key={index} className="mr-2.5 inline-block">
              {group}
            </span>
          ))}
        </code>
        <Button variant="secondary" onClick={copy} className="shrink-0">
          <Copy aria-hidden size={16} />
          {t("appPasswordCopy")}
        </Button>
      </div>
      <p className="text-ink-muted text-sm">{t("appPasswordShownOnce")}</p>
      <button
        type="button"
        onClick={onSetUp}
        className="self-start font-medium text-accent text-sm underline-offset-2 hover:underline"
      >
        {t("syncSetup")}
      </button>
    </div>
  );
}

export function EReaders() {
  const { t } = useTranslation("account");
  const { data: session } = useSuspenseQuery(sessionQuery);
  const queryClient = useQueryClient();
  const format = useFormat();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const setup = useRef<HTMLDivElement>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [created, setCreated] = useState<{
    name: string;
    secret: string;
  } | null>(null);

  const { origin } = window.location;

  const { data } = useQuery({
    queryKey: queryKeys.appPasswords,
    queryFn: () => unwrap(api.account["app-passwords"].$get()),
  });

  const create = useMutation({
    mutationFn: (name: string) =>
      unwrap(api.account["app-passwords"].$post({ json: { name } })),
    onSuccess: (result) => {
      setCreated({ name: result.appPassword.name, secret: result.secret });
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

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const name = String(new FormData(form).get("name")).trim();
    if (!name) return;
    create.mutate(name, { onSuccess: () => form.reset() });
  };

  const openSetup = () => {
    flushSync(() => setSetupOpen(true));
    setup.current?.focus();
  };

  const items = data?.items ?? [];
  const needs =
    !data || items.some((item) => item.syncs)
      ? null
      : items.length === 0
        ? "syncNeedsFirst"
        : "syncNeedsNew";

  return (
    <Section
      title={t("opdsTitle")}
      intro={t("ereadersIntro")}
      className="lg:col-span-2"
      action={
        <a
          href={helpUrl}
          target="_blank"
          rel="noreferrer"
          className="font-medium text-sm"
        >
          {t("ereadersHelp")}
        </a>
      }
    >
      <div className="grid grid-cols-1 gap-x-7 gap-y-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-3">
          <h3 className={headingClass}>{t("appPasswordsHeading")}</h3>
          <form onSubmit={submit} className="flex flex-col gap-3">
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <Field
                  label={t("appPasswordName")}
                  name="name"
                  placeholder={t("appPasswordPlaceholder")}
                  maxLength={100}
                  pattern=".*\S.*"
                  required
                  onChange={() => create.reset()}
                />
              </div>
              <Button type="submit" disabled={create.isPending}>
                {t("appPasswordCreate")}
              </Button>
            </div>
            <FormError>
              {create.error ? errorMessage(create.error) : undefined}
            </FormError>
          </form>

          {created && <NewPassword {...created} onSetUp={openSetup} />}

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
                    {!item.syncs && (
                      <p className="text-ink-muted text-xs">
                        {t("appPasswordDownloadOnly")}
                      </p>
                    )}
                    {item.unknownBookAt !== null && (
                      <p className="text-ink-muted text-xs">
                        {t("appPasswordUnknownBook", {
                          date: format.date(item.unknownBookAt),
                        })}
                      </p>
                    )}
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
        </div>

        <div className="flex min-w-0 flex-col gap-4 border-border border-t pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-7">
          <div className="flex flex-col gap-3">
            <h3 className={headingClass}>{t("opdsHeading")}</h3>
            <Address
              name={t("opdsAddress")}
              value={`${origin}/opds`}
              copied={t("opdsCopied")}
            />
          </div>
          <div className="flex flex-col gap-3 border-border border-t pt-4">
            <div className="flex flex-col gap-1">
              <h3 className={headingClass}>{t("syncHeading")}</h3>
              <p className="text-ink-muted text-sm">{t("syncIntro")}</p>
            </div>
            <Address
              name={t("syncAddress")}
              value={`${origin}/kosync`}
              copied={t("syncAddressCopied")}
            />
            <Button
              variant="secondary"
              aria-expanded={setupOpen}
              aria-controls={koreaderSetupId}
              onClick={() => setSetupOpen(!setupOpen)}
              className="self-start"
            >
              {t("syncSetup")}
              {setupOpen ? (
                <ChevronUp aria-hidden size={16} />
              ) : (
                <ChevronDown aria-hidden size={16} />
              )}
            </Button>
          </div>
        </div>
      </div>

      <KoreaderSetup
        ref={setup}
        hidden={!setupOpen}
        email={session?.user.email ?? ""}
        needs={needs}
      />
    </Section>
  );
}
