import { lineQuery } from "@hootshelf/core";
import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { useTranslation } from "react-i18next";
import { useToast } from "../../components/ui/toast";
import { ApiError, api, unwrap } from "../../lib/api";
import { invalidate, queryKeys } from "../../lib/query-keys";
import { apiFilters, type LibraryFilters } from "../library/search";

/** Where lines are looked for: one audiobook, or the books the filters leave. */
export type LineScope = { fileId?: string; filters?: LibraryFilters };

/** The search's parameters. The Library's own words and order play no part. */
export function lineParams(
  q: string,
  limit: number,
  { fileId, filters = {} }: LineScope,
) {
  const { q: _q, sort: _sort, ...rest } = filters;
  return {
    ...apiFilters(rest),
    fileId,
    q: q.trim(),
    limit: String(limit),
  };
}

export const linesQuery = (q: string, limit: number, scope: LineScope) => {
  const query = lineParams(q, limit, scope);
  return queryOptions({
    queryKey: queryKeys.library.lines(query),
    queryFn: ({ signal }) =>
      unwrap(api.transcripts.search.$get({ query }, { init: { signal } })),
    enabled: lineQuery(q) !== null,
    placeholderData: keepPreviousData,
    // Searches wait in line, so one that ran out of time would hold up others again.
    retry: false,
  });
};

export type TranscriptState = InferResponseType<
  (typeof api.files)[":fileId"]["transcript"]["$get"],
  200
>;

/** An audiobook's tracks and whether it has a transcript. */
export const transcriptQuery = (fileId: string) =>
  queryOptions({
    queryKey: queryKeys.files.transcript(fileId),
    queryFn: () =>
      unwrap(api.files[":fileId"].transcript.$get({ param: { fileId } })),
  });

/** The lines of the transcript made at `createdAt`; only an unfinished one gets more. */
export const transcriptLinesQuery = (fileId: string, createdAt: number) =>
  queryOptions({
    queryKey: queryKeys.files.transcriptLines(fileId, createdAt),
    queryFn: () =>
      unwrap(api.files[":fileId"].transcript.lines.$get({ param: { fileId } })),
    // An unfinished one may have grown since it was last open.
    staleTime: ({ state }) =>
      state.data?.until === null ? Number.POSITIVE_INFINITY : 0,
  });

/** `createdAt` is the audiobook's, as the files were checked against. */
export function useSaveTranscript(fileId: string) {
  const { t } = useTranslation("transcripts");
  const queryClient = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (json: {
      createdAt: number;
      files: { name: string; text: string }[];
    }) =>
      unwrap(api.files[":fileId"].transcript.$put({ param: { fileId }, json })),
    onSuccess: async () => {
      await invalidate(queryClient, "transcripts");
      toast({ message: t("saved") });
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.code === "audiobook_replaced") {
        await invalidate(queryClient, "transcripts");
      }
    },
  });
}

export function useRemoveTranscript(fileId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      unwrap(api.files[":fileId"].transcript.$delete({ param: { fileId } })),
    onSuccess: () => invalidate(queryClient, "transcripts"),
  });
}
