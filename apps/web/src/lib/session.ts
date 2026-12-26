import { queryOptions } from "@tanstack/react-query";
import { ApiError, api, unwrap } from "./api";
import { queryKeys } from "./query-keys";

export const instanceQuery = queryOptions({
  queryKey: queryKeys.instance,
  queryFn: () => unwrap(api.instance.$get()),
  staleTime: Number.POSITIVE_INFINITY,
  // Every page asks for it first. Forgotten, a page opened while the server is
  // away would take down the whole app, with the player and the transcriber.
  gcTime: Number.POSITIVE_INFINITY,
});

export const sessionQuery = queryOptions({
  queryKey: queryKeys.session,
  queryFn: async () => {
    try {
      return await unwrap(api.session.$get());
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  },
  staleTime: 60_000,
});
