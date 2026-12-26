import {
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useToast } from "../../components/ui/toast";
import { ApiError, api, unwrap } from "../../lib/api";
import { invalidate, queryKeys } from "../../lib/query-keys";

/** An audiobook's tracks and whether it has a transcript. */
export const transcriptQuery = (fileId: string) =>
  queryOptions({
    queryKey: queryKeys.files.transcript(fileId),
    queryFn: () =>
      unwrap(api.files[":fileId"].transcript.$get({ param: { fileId } })),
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
