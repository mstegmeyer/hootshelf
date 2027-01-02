import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { Field, FormError } from "../../components/ui/field";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { queryKeys } from "../../lib/query-keys";
import { useErrorMessage } from "../../lib/use-error-message";
import { Address } from "./address";
import { NewSecret } from "./new-secret";
import { Section } from "./section";

const helpUrl =
  "https://github.com/mstegmeyer/hootshelf/wiki/Assistants-and-Scripts";

const headingClass = "font-semibold text-base text-ink";

const accessLabels = { write: "apiKeyWrite", read: "apiKeyRead" } as const;

type Access = keyof typeof accessLabels;

export function Assistants() {
  const { t } = useTranslation("account");
  const queryClient = useQueryClient();
  const format = useFormat();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const [created, setCreated] = useState<{
    id: string;
    name: string;
    secret: string;
  } | null>(null);

  const { data } = useQuery({
    queryKey: queryKeys.apiKeys,
    queryFn: () => unwrap(api.account["api-keys"].$get()),
  });

  const create = useMutation({
    mutationFn: (json: { name: string; access: Access }) =>
      unwrap(api.account["api-keys"].$post({ json })),
    onSuccess: (result) => {
      const { id, name } = result.apiKey;
      setCreated({ id, name, secret: result.secret });
      queryClient.invalidateQueries({ queryKey: queryKeys.apiKeys });
    },
  });

  const revoke = useMutation({
    mutationFn: (id: string) =>
      unwrap(api.account["api-keys"][":id"].$delete({ param: { id } })),
    onSuccess: (_, id) => {
      setCreated((shown) => (shown?.id === id ? null : shown));
      toast({ message: t("apiKeyRevoked") });
      queryClient.invalidateQueries({ queryKey: queryKeys.apiKeys });
    },
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const name = String(fields.get("name")).trim();
    if (!name) return;
    create.mutate(
      { name, access: fields.get("access") as Access },
      { onSuccess: () => form.reset() },
    );
  };

  const items = data?.items ?? [];
  const mcpAddress = `${window.location.origin}/mcp`;
  const command = `claude mcp add --transport http hootshelf ${mcpAddress} --header "Authorization: Bearer ${created?.secret ?? `<${t("claudeCodeKey")}>`}"`;

  return (
    <Section
      title={t("assistantsTitle")}
      intro={t("assistantsIntro")}
      action={
        <a
          href={helpUrl}
          target="_blank"
          rel="noreferrer"
          className="font-medium text-sm"
        >
          {t("assistantsHelp")}
        </a>
      }
    >
      <div className="grid grid-cols-1 gap-x-7 gap-y-4 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-3">
          <h3 className={headingClass}>{t("apiKeysHeading")}</h3>
          <form onSubmit={submit} className="flex flex-col gap-3">
            <Field
              label={t("apiKeyName")}
              name="name"
              placeholder={t("apiKeyPlaceholder")}
              maxLength={100}
              pattern=".*\S.*"
              required
              onChange={() => create.reset()}
            />
            <fieldset>
              <legend className="mb-1.5 font-semibold text-[13px] leading-[18px]">
                {t("apiKeyAccess")}
              </legend>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {(Object.keys(accessLabels) as Access[]).map((value) => (
                  <label
                    key={value}
                    className="flex cursor-pointer items-center gap-2 text-sm"
                  >
                    <input
                      type="radio"
                      name="access"
                      value={value}
                      defaultChecked={value === "write"}
                      className="size-[18px] shrink-0 accent-accent"
                    />
                    {t(accessLabels[value])}
                  </label>
                ))}
              </div>
            </fieldset>
            <Button
              type="submit"
              pending={create.isPending}
              className="self-start"
            >
              {t("appPasswordCreate")}
            </Button>
            <FormError>
              {create.error ? errorMessage(create.error) : undefined}
            </FormError>
          </form>

          {created && (
            <NewSecret
              title={t("apiKeyCreatedTitle", { name: created.name })}
              secret={created.secret}
              copyLabel={t("apiKeyCopy")}
              copiedMessage={t("apiKeyCopied")}
              copyFailedMessage={t("apiKeyCopyFailed")}
              hint={t("apiKeyShownOnce")}
            />
          )}

          <FormError>
            {revoke.error ? errorMessage(revoke.error) : undefined}
          </FormError>

          {data && items.length === 0 && (
            <p className="text-ink-muted text-sm">{t("apiKeyEmpty")}</p>
          )}
          {items.length > 0 && (
            <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-sm">{item.name}</p>
                    <p className="text-ink-muted text-xs">
                      {t(accessLabels[item.access])}
                      {" · "}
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
                    pending={revoke.isPending && revoke.variables === item.id}
                    blocked={revoke.isPending}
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

        <div className="flex min-w-0 flex-col gap-3 border-border border-t pt-4 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-7">
          <h3 className={headingClass}>{t("connectHeading")}</h3>
          <Address
            label={t("mcpAddress")}
            value={mcpAddress}
            copied={t("mcpCopied")}
          />
          <Address
            label={t("claudeCodeCommand")}
            value={command}
            copied={t("claudeCodeCopied")}
            copyFailed={t("claudeCodeCopyFailed")}
          />
          <p className="text-ink-muted text-sm">
            {t("mcpPublicHint")} {t("mcpPrivacyHint")}
          </p>
        </div>
      </div>
    </Section>
  );
}
