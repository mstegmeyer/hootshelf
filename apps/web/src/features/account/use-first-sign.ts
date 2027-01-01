import { queryOptions, useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";

export const phonesQuery = queryOptions({
  queryKey: queryKeys.phones,
  queryFn: () => unwrap(api.account.phones.$get()),
});

export const appPasswordsQuery = queryOptions({
  queryKey: queryKeys.appPasswords,
  queryFn: () => unwrap(api.account["app-passwords"].$get()),
});

export const apiKeysQuery = queryOptions({
  queryKey: queryKeys.apiKeys,
  queryFn: () => unwrap(api.account["api-keys"].$get()),
});

const signs = {
  phone: phonesQuery,
  reader: appPasswordsQuery,
  assistant: apiKeysQuery,
};

const askEveryMs = 2000;

/**
 * Whether what is being connected has shown up: for a phone a sign-in that was
 * not there when the steps opened, otherwise the first use of the password or
 * key `id`. Asks every two seconds while `waiting` and the page is visible.
 */
export function useFirstSign({
  kind,
  id,
  waiting,
}: {
  kind: keyof typeof signs;
  id?: string;
  waiting: boolean;
}): boolean {
  const [found, setFound] = useState(false);
  const known = useRef<Set<string>>(null);
  const [openedAt] = useState(() => Date.now());
  const { queryKey, queryFn } = signs[kind];
  const { data, dataUpdatedAt } = useQuery({
    queryKey,
    queryFn: queryFn as unknown as () => Promise<{
      items: { id: string; lastUsedAt?: number | null }[];
    }>,
    refetchOnMount: "always",
    refetchInterval: waiting && !found ? askEveryMs : false,
  });

  if (!found && data) {
    // An older answer from the cache would take a phone for new.
    if (dataUpdatedAt >= openedAt) {
      known.current ??= new Set(data.items.map((item) => item.id));
    }
    const shownUp = data.items.some((item) =>
      kind === "phone"
        ? known.current !== null && !known.current.has(item.id)
        : item.id === id && item.lastUsedAt != null,
    );
    if (shownUp) setFound(true);
  }
  return found;
}
