import { MutationObserver, type QueryClient } from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { invalidate } from "../../lib/query-keys";
import { audiobookQuery } from "../audiobooks/queries";
import { transcriptQuery } from "./queries";
import type { TranscriberCalls } from "./transcriber";
import type { Piece } from "./worker-messages";

// The transcriber tries again itself, after it has read the state: a request
// that TanStack Query holds back until there is a connection would skip that.
const atOnce = { networkMode: "always" } as const;

/** What the transcriber asks of the server and tells it. */
export function transcriberCalls(queryClient: QueryClient): TranscriberCalls {
  // Mutations, so that an expired session leads to the sign-in page.
  const state = new MutationObserver(queryClient, {
    ...atOnce,
    mutationFn: async (fileId: string) => {
      const answer = await unwrap(
        api.files[":fileId"].transcript.$get({ param: { fileId } }),
      );
      // The answer to the last piece may have been lost, so that `append`
      // never saw the transcript complete.
      if (answer.transcript?.until === null) {
        void invalidate(queryClient, "transcripts");
      }
      return answer;
    },
  });

  const lines = new MutationObserver(queryClient, {
    ...atOnce,
    mutationFn: async ({
      fileId,
      body,
    }: {
      fileId: string;
      body: { createdAt: number } & Piece;
    }) => {
      const answer = await unwrap(
        api.files[":fileId"].transcript.lines.$post({
          param: { fileId },
          json: body,
        }),
      );
      queryClient.setQueryData(transcriptQuery(fileId).queryKey, answer);
      // Not for the pieces in between: it would load the Library again every
      // few seconds.
      if (body.from === 0 || answer.transcript?.until === null) {
        void invalidate(queryClient, "transcripts");
      }
      return answer;
    },
  });

  return {
    state: (fileId) => state.mutate(fileId),
    tracks: async (fileId) => {
      const { tracks } = await queryClient.fetchQuery({
        ...audiobookQuery(fileId),
        ...atOnce,
        staleTime: 0,
        retry: false,
      });
      return tracks.map(({ url, duration }) => ({ url, duration }));
    },
    append: (fileId, body) => lines.mutate({ fileId, body }),
  };
}
