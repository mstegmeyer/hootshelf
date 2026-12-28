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
import { NewSecret } from "./new-secret";
import { Section } from "./section";

const accessLabels = { write: "apiKeyWrite", read: "apiKeyRead" } as const;

type Access = keyof typeof accessLabels;

export function Assistants() {
  const { t } = useTranslation("account");
  const queryClient = useQueryClient();
  const format = useFormat();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const [created, setCreated] = useState<{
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
      setCreated({ name: result.apiKey.name, secret: result.secret });
      queryClient.invalidateQueries({ queryKey: queryKeys.apiKeys });
    },
  });

  const revoke = useMutation({
    mutationFn: (id: string) =>
      unwrap(api.account["api-keys"][":id"].$delete({ param: { id } })),
    onSuccess: () => {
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

  return (
    <Section title={t("assistantsTitle")} intro={t("assistantsIntro")}>
      <div className="flex min-w-0 flex-col gap-3">
        <h3 className="font-semibold text-base text-ink">
          {t("apiKeysHeading")}
        </h3>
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
            disabled={create.isPending}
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
    </Section>
  );
}
