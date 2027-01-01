import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { CircleCheck } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { Field, FormError } from "../../components/ui/field";
import { Ring } from "../../components/ui/ring";
import { api, unwrap } from "../../lib/api";
import { cn } from "../../lib/cn";
import { queryKeys } from "../../lib/query-keys";
import { instanceQuery, sessionQuery } from "../../lib/session";
import { useErrorMessage } from "../../lib/use-error-message";
import { Address } from "./address";
import { KoreaderSetup } from "./koreader-setup";
import { NewSecret } from "./new-secret";
import {
  appStoreUrl,
  connectLink,
  isLocalOnlyHost,
  phoneAppSectionId,
  playStoreUrl,
} from "./phone-app";
import { QrCode } from "./qr-code";
import { Section } from "./section";
import { useFirstSign } from "./use-first-sign";

const wiki = "https://github.com/mstegmeyer/hootshelf/wiki/";

export type Kind = "phone" | "reader" | "assistant";

export const kindAnchors: Record<Kind, string> = {
  phone: phoneAppSectionId,
  reader: "e-readers",
  assistant: "assistants",
};

type FlowProps = {
  /** Whether the person just chose it, so the focus follows. */
  focus: boolean;
  onClose: () => void;
};

type Step = 1 | 2 | 3;

/** Three numbered steps, of which the next opens by itself. */
function Steps({
  kind,
  title,
  intro,
  help,
  focus,
  step,
  connected,
  names,
  waiting,
  done,
  first,
  second,
  onClose,
}: FlowProps & {
  kind: Kind;
  title: string;
  intro: string;
  help?: string;
  step: Step;
  connected: boolean;
  names: [string, string, string];
  waiting: string;
  done: string;
  first: ReactNode;
  second: ReactNode;
}) {
  const { t } = useTranslation(["connect-devices", "account"]);
  const heading = useRef<HTMLHeadingElement>(null);
  const stepHeadings = useRef<(HTMLHeadingElement | null)[]>([]);
  const shownStep = useRef(step);
  const success = useRef<HTMLParagraphElement>(null);
  const reached = connected ? 3 : step;

  useEffect(() => {
    if (focus) heading.current?.focus();
  }, [focus]);

  // The button that ended a step went with it.
  useEffect(() => {
    if (step === shownStep.current) return;
    shownStep.current = step;
    if (document.activeElement === document.body) {
      stepHeadings.current[step - 1]?.focus();
    }
  }, [step]);

  // A phone may sign in while the focus is on a button that then goes.
  useEffect(() => {
    if (connected && document.activeElement === document.body) {
      success.current?.focus();
    }
  }, [connected]);

  return (
    <Section
      anchor={kindAnchors[kind]}
      headingRef={heading}
      title={title}
      intro={intro}
      action={
        help && (
          <a
            href={`${wiki}${help}`}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-sm"
          >
            {t("account:assistantsHelp")}
          </a>
        )
      }
    >
      <ol className="flex flex-col gap-5">
        {names.map((name, index) => {
          const number = index + 1;
          return (
            <li key={name} className="flex gap-3">
              <span
                aria-hidden
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full font-semibold text-sm",
                  number <= reached
                    ? "bg-accent text-on-accent"
                    : "bg-chip text-ink-muted",
                )}
              >
                {number}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <h3
                  ref={(element) => {
                    stepHeadings.current[index] = element;
                  }}
                  tabIndex={-1}
                  className={cn(
                    "font-semibold text-base leading-7",
                    number > reached && "text-ink-muted",
                  )}
                >
                  {name}
                </h3>
                {number === 1 && reached === 1 && first}
                {number === 2 && reached >= 2 && second}
                {number === 3 && (
                  <div role="status">
                    {connected ? (
                      <p
                        ref={success}
                        tabIndex={-1}
                        className="flex items-center gap-2 font-semibold text-sm"
                      >
                        <CircleCheck
                          aria-hidden
                          size={20}
                          className="shrink-0 animate-pop text-accent"
                        />
                        {done}
                      </p>
                    ) : (
                      step === 3 && (
                        <div className="flex items-start gap-2 text-sm">
                          <Ring phase="working" />
                          <div>
                            <p className="font-semibold">{waiting}</p>
                            <p className="text-ink-muted">{t("noticing")}</p>
                          </div>
                        </div>
                      )
                    )}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <Button variant="secondary" onClick={onClose} className="self-start">
        {connected ? t("done") : t("later")}
      </Button>
    </Section>
  );
}

const storeLinks = [
  { key: "appStore", url: appStoreUrl },
  { key: "playStore", url: playStoreUrl },
] as const;

export function PhoneSteps(props: FlowProps) {
  const { t } = useTranslation(["connect-devices", "account"]);
  const { data: session } = useSuspenseQuery(sessionQuery);
  const [step, setStep] = useState<Step>(1);
  const connected = useFirstSign({ kind: "phone", waiting: step > 1 });
  const { origin, hostname } = window.location;
  const isLocal = isLocalOnlyHost(hostname);
  const stores = storeLinks.filter(
    (link): link is { key: typeof link.key; url: string } => link.url !== null,
  );

  return (
    <Steps
      {...props}
      kind="phone"
      title={t("account:phoneTitle")}
      intro={t("account:phoneIntro")}
      step={step}
      connected={connected}
      names={[t("getApp"), t("scan"), t("waitPhone")]}
      waiting={t("waitPhone")}
      done={t("phoneDone")}
      first={
        <>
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
                    {t(`account:${key}`)}
                  </a>
                </li>
              ))}
            </ul>
          )}
          <Button onClick={() => setStep(2)} className="self-start">
            {t("haveApp")}
          </Button>
        </>
      }
      second={
        <>
          {session && !isLocal && (
            <div className="flex flex-col items-start gap-2">
              <QrCode
                value={connectLink(origin, session.user.email)}
                label={t("account:phoneQr")}
                className="size-44 rounded-lg border border-border bg-white p-2"
              />
              <p className="text-ink-muted text-sm">
                {t("account:phoneQrHint")}
              </p>
            </div>
          )}
          <Address
            label={t("account:phoneAddress")}
            value={origin}
            copied={t("account:phoneCopied")}
            onCopy={() => setStep(3)}
          />
          {isLocal && (
            <p className="rounded-lg bg-lent-tint p-3 text-lent text-sm">
              {t("account:phoneLocalOnly")}
            </p>
          )}
          {session && (
            <p className="text-sm">
              {t("account:phoneSignIn", { email: session.user.email })}
            </p>
          )}
          {step === 2 && !connected && (
            <Button onClick={() => setStep(3)} className="self-start">
              {t("haveIt")}
            </Button>
          )}
        </>
      }
    />
  );
}

/** Whether the signed-in account is one of the demo's, which makes no secrets. */
function useIsDemoAccount() {
  const { data: session } = useSuspenseQuery(sessionQuery);
  const { data: instance } = useSuspenseQuery(instanceQuery);
  return Boolean(
    instance.demo?.accounts.some(
      (account) => account.email === session?.user.email,
    ),
  );
}

/** In groups of four that only the layout makes, so copying takes no spaces. */
const inGroups = (password: string) =>
  password.match(/.{1,4}/g)?.map((group, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: the groups never move
    <span key={index} className="mr-2.5 inline-block">
      {group}
    </span>
  ));

const radioClass = "size-[18px] shrink-0 accent-accent";
const radioLabelClass = "flex cursor-pointer items-center gap-2 text-sm";

function Choice<T extends string>({
  legend,
  name,
  value,
  options,
  locked,
  onChange,
}: {
  legend: string;
  name: string;
  value: T;
  options: [T, string][];
  /** While it is sent: it keeps the focus and what was chosen. */
  locked: boolean;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="sr-only">{legend}</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {options.map(([option, label]) => (
          <label key={option} className={radioLabelClass}>
            <input
              type="radio"
              name={name}
              checked={value === option}
              aria-disabled={locked || undefined}
              onChange={() => {
                if (!locked) onChange(option);
              }}
              className={radioClass}
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

type Made = { id: string; secret: string };

export function ReaderSteps({
  onMade,
  ...props
}: FlowProps & { onMade: (id: string) => void }) {
  const { t } = useTranslation(["connect-devices", "account"]);
  const { data: session } = useSuspenseQuery(sessionQuery);
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const isDemo = useIsDemoAccount();
  const [device, setDevice] = useState<"koreader" | "opds">("koreader");
  const [typed, setTyped] = useState<string | null>(null);
  const [made, setMade] = useState<Made>();
  const [step, setStep] = useState<Step>(1);
  const connected = useFirstSign({
    kind: "reader",
    id: made?.id,
    waiting: step === 3,
  });
  const name = typed ?? t(device === "koreader" ? "koreader" : "ereaderName");
  const { origin } = window.location;

  const create = useMutation({
    mutationFn: (name: string) =>
      unwrap(api.account["app-passwords"].$post({ json: { name } })),
    // The secret must not outlive the steps in the cache.
    gcTime: 0,
    // Sent later, nobody would be there to see the secret.
    networkMode: "always",
    // Also after a lost answer: it may have been made all the same.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.appPasswords });
    },
  });

  const submit = () => {
    if (!name.trim()) return;
    create.mutate(name.trim(), {
      onSuccess: ({ appPassword, secret }) => {
        setMade({ id: appPassword.id, secret });
        setStep(2);
        onMade(appPassword.id);
      },
    });
  };

  return (
    <Steps
      {...props}
      kind="reader"
      title={t("account:opdsTitle")}
      intro={t("account:ereadersIntro")}
      help="E-readers-and-OPDS"
      step={step}
      connected={connected}
      names={[t("what"), t("enter"), t("waitReader")]}
      waiting={t("waitReader")}
      done={t("readerDone")}
      first={
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
          className="flex flex-col items-start gap-3"
        >
          <Choice
            legend={t("what")}
            name="device"
            value={device}
            options={[
              ["koreader", t("koreader")],
              ["opds", t("opds")],
            ]}
            locked={create.isPending}
            onChange={setDevice}
          />
          <div className="self-stretch">
            <Field
              label={t("account:appPasswordName")}
              value={name}
              onChange={(event) => {
                setTyped(event.target.value);
                if (create.isError) create.reset();
              }}
              readOnly={create.isPending}
              maxLength={100}
              pattern=".*\S.*"
              required
            />
          </div>
          {isDemo && <p className="text-sm">{t("demoPassword")}</p>}
          <Button type="submit" pending={create.isPending} blocked={isDemo}>
            {t("makePassword")}
          </Button>
          <FormError>
            {create.error ? errorMessage(create.error) : undefined}
          </FormError>
        </form>
      }
      second={
        made && (
          <>
            <Address
              label={t("account:opdsAddress")}
              value={`${origin}/opds`}
              copied={t("account:opdsCopied")}
            />
            {device === "koreader" && (
              <Address
                label={t("account:syncAddress")}
                value={`${origin}/kosync`}
                copied={t("account:syncAddressCopied")}
              />
            )}
            <NewSecret
              title={t("newPassword")}
              secret={made.secret}
              shown={inGroups(made.secret)}
              copyLabel={t("account:appPasswordCopy")}
              copiedMessage={t("account:appPasswordCopied")}
              copyFailedMessage={t("account:appPasswordCopyFailed")}
              hint={t("account:appPasswordShownOnce")}
              onCopy={() => setStep(3)}
            />
            {device === "koreader" && (
              <KoreaderSetup email={session?.user.email ?? ""} />
            )}
            {step === 2 && (
              <Button onClick={() => setStep(3)} className="self-start">
                {t("haveIt")}
              </Button>
            )}
          </>
        )
      }
    />
  );
}

const accessLabels = { read: "apiKeyRead", write: "apiKeyWrite" } as const;

type Access = keyof typeof accessLabels;

export function AssistantSteps({
  onMade,
  ...props
}: FlowProps & { onMade: (id: string) => void }) {
  const { t } = useTranslation(["connect-devices", "account"]);
  const queryClient = useQueryClient();
  const errorMessage = useErrorMessage();
  const isDemo = useIsDemoAccount();
  const [access, setAccess] = useState<Access>("read");
  const [typed, setTyped] = useState<string | null>(null);
  const [made, setMade] = useState<Made>();
  const [step, setStep] = useState<Step>(1);
  const connected = useFirstSign({
    kind: "assistant",
    id: made?.id,
    waiting: step === 3,
  });
  const name = typed ?? t("assistantName");
  const mcpAddress = `${window.location.origin}/mcp`;

  const create = useMutation({
    mutationFn: (json: { name: string; access: Access }) =>
      unwrap(api.account["api-keys"].$post({ json })),
    gcTime: 0,
    networkMode: "always",
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.apiKeys });
    },
  });

  const submit = () => {
    if (!name.trim()) return;
    create.mutate(
      { name: name.trim(), access },
      {
        onSuccess: ({ apiKey, secret }) => {
          setMade({ id: apiKey.id, secret });
          setStep(2);
          onMade(apiKey.id);
        },
      },
    );
  };

  return (
    <Steps
      {...props}
      kind="assistant"
      title={t("account:assistantsTitle")}
      intro={t("account:assistantsIntro")}
      help="Assistants-and-Scripts"
      step={step}
      connected={connected}
      names={[t("may"), t("giveKey"), t("waitAssistant")]}
      waiting={t("waitAssistant")}
      done={t("assistantDone")}
      first={
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
          className="flex flex-col items-start gap-3"
        >
          <Choice
            legend={t("account:apiKeyAccess")}
            name="access"
            value={access}
            options={[
              ["read", t("account:apiKeyRead")],
              ["write", t("account:apiKeyWrite")],
            ]}
            locked={create.isPending}
            onChange={setAccess}
          />
          <div className="self-stretch">
            <Field
              label={t("account:apiKeyName")}
              value={name}
              onChange={(event) => {
                setTyped(event.target.value);
                if (create.isError) create.reset();
              }}
              readOnly={create.isPending}
              maxLength={100}
              pattern=".*\S.*"
              required
            />
          </div>
          {isDemo && <p className="text-sm">{t("demoKey")}</p>}
          <Button type="submit" pending={create.isPending} blocked={isDemo}>
            {t("makeKey")}
          </Button>
          <FormError>
            {create.error ? errorMessage(create.error) : undefined}
          </FormError>
        </form>
      }
      second={
        made && (
          <>
            <Address
              label={t("account:mcpAddress")}
              value={mcpAddress}
              copied={t("account:mcpCopied")}
            />
            <NewSecret
              title={t("newKey")}
              secret={made.secret}
              copyLabel={t("account:apiKeyCopy")}
              copiedMessage={t("account:apiKeyCopied")}
              copyFailedMessage={t("account:apiKeyCopyFailed")}
              hint={t("account:apiKeyShownOnce")}
              onCopy={() => setStep(3)}
            />
            <Address
              label={t("account:claudeCodeCommand")}
              value={`claude mcp add --transport http hootshelf ${mcpAddress} --header "Authorization: Bearer ${made.secret}"`}
              copied={t("account:claudeCodeCopied")}
              copyFailed={t("account:claudeCodeCopyFailed")}
              onCopy={() => setStep(3)}
            />
            <p className="text-ink-muted text-sm">
              {t("account:mcpPublicHint")} {t("account:mcpPrivacyHint")}
            </p>
            {step === 2 && (
              <Button onClick={() => setStep(3)} className="self-start">
                {t("haveIt")}
              </Button>
            )}
          </>
        )
      }
    />
  );
}
