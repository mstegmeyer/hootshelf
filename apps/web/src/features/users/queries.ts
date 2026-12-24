import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";

export const usersQuery = infiniteQueryOptions({
  queryKey: queryKeys.users.all,
  queryFn: ({ pageParam }) =>
    unwrap(api.users.$get({ query: { cursor: pageParam } })),
  initialPageParam: undefined as string | undefined,
  getNextPageParam: (page) => page.nextCursor ?? undefined,
});

export const defaultLanguageQuery = queryOptions({
  queryKey: queryKeys.users.defaultLanguage(),
  queryFn: () => unwrap(api.users["default-language"].$get()),
});
