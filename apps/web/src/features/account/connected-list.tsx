import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Smartphone, Sparkles, TabletSmartphone } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { QueryError } from "../../components/shell/error-states";
import { useToast } from "../../components/ui/toast";
import { api, unwrap } from "../../lib/api";
import { useFormat } from "../../lib/format";
import { queryKeys } from "../../lib/query-keys";
import { RevokeButton } from "./revoke-button";
import { Section } from "./section";
import { apiKeysQuery, appPasswordsQuery, phonesQuery } from "./use-first-sign";

type Item = {
  id: string;
  since: number;
  icon: typeof Smartphone;
  name: string;
  details: string[];
  action?: ReactNode;
};

/** Everything that is signed in or holds a password or key, newest first. */
export function ConnectedList({
  onRevoked,
}: {
  onRevoked: (id: string) => void;
}) {
  const { t } = useTranslation(["connect-devices", "account"]);
  const format = useFormat();
  const toast = useToast();
  const queryClient = useQueryClient();
  const phones = useQuery(phonesQuery);
  const passwords = useQuery(appPasswordsQuery);
  const keys = useQuery(apiKeysQuery);
  const queries = [phones, passwords, keys];

  const used = (at: number | null) =>
    at === null
      ? t("notUsed")
      : t("account:appPasswordLastUsed", { date: format.date(at) });
  const created = (at: number) =>
    t("account:appPasswordCreatedAt", { date: format.date(at) });

  const revoked = (
    id: string,
    message: string,
    queryKey: readonly string[],
  ) => {
    onRevoked(id);
    toast({ message });
    queryClient.invalidateQueries({ queryKey });
  };

  const items: Item[] = [
    ...(phones.data?.items ?? []).map((phone) => ({
      id: phone.id,
      since: phone.signedInAt,
      icon: Smartphone,
      name: t("account:phoneTitle"),
      details: [
        t("signedIn", { date: format.date(phone.signedInAt) }),
        t("lastThere", { date: format.date(phone.lastSeenAt) }),
        t("onPhone"),
      ],
    })),
    ...(passwords.data?.items ?? []).map((password) => ({
      id: password.id,
      since: password.createdAt,
      icon: TabletSmartphone,
      name: password.name,
      details: [
        created(password.createdAt),
        used(password.lastUsedAt),
        ...(password.syncs ? [] : [t("account:appPasswordDownloadOnly")]),
        ...(password.unknownBookAt === null
          ? []
          : [
              t("account:appPasswordUnknownBook", {
                date: format.date(password.unknownBookAt),
              }),
            ]),
      ],
      action: (
        <RevokeButton
          name={password.name}
          revoke={() =>
            unwrap(
              api.account["app-passwords"][":id"].$delete({
                param: { id: password.id },
              }),
            )
          }
          onRevoked={() =>
            revoked(
              password.id,
              t("account:appPasswordRevoked"),
              queryKeys.appPasswords,
            )
          }
        />
      ),
    })),
    ...(keys.data?.items ?? []).map((key) => ({
      id: key.id,
      since: key.createdAt,
      icon: Sparkles,
      name: key.name,
      details: [
        t(
          key.access === "write" ? "account:apiKeyWrite" : "account:apiKeyRead",
        ),
        created(key.createdAt),
        used(key.lastUsedAt),
      ],
      action: (
        <RevokeButton
          name={key.name}
          revoke={() =>
            unwrap(
              api.account["api-keys"][":id"].$delete({ param: { id: key.id } }),
            )
          }
          onRevoked={() =>
            revoked(key.id, t("account:apiKeyRevoked"), queryKeys.apiKeys)
          }
        />
      ),
    })),
  ].sort((a, b) => b.since - a.since);

  const failed = queries.find((query) => query.isError && !query.data);

  return (
    <Section title={t("connected")}>
      {failed?.error ? (
        <QueryError
          error={failed.error}
          onRetry={() => {
            for (const query of queries) void query.refetch();
          }}
        />
      ) : queries.some((query) => !query.data) ? null : items.length === 0 ? (
        <p className="text-ink-muted text-sm">{t("nothing")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-3 px-3 py-2.5">
              <item.icon
                aria-hidden
                size={20}
                className="shrink-0 text-ink-muted"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-sm">{item.name}</p>
                <p className="text-ink-muted text-xs">
                  {item.details.join(" · ")}
                </p>
              </div>
              {item.action}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
