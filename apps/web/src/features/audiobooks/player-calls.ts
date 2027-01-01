import { goesBackWithPlayer, type StampedSettings } from "@hootshelf/core";
import { MutationObserver, type QueryClient } from "@tanstack/react-query";
import { api, unwrap } from "../../lib/api";
import { bookQuery } from "../books/queries";
import { logPlace } from "../reading/log-place";
import { myReadingQuery, refreshReading } from "../reading/queries";
import { ignoreUnlessUnauthorized } from "../reading/tracking";
import type { ServerSettings } from "./player-settings";
import { audiobookQuery, playerSettingsQuery, positionQuery } from "./queries";
import type { placeBody } from "./tracking";

/** Sent with `keepalive` so that it still goes out when the page is closing. */
const lasting = { init: { keepalive: true } };

const fresh = { staleTime: 0 };

/** What the player asks of the server and tells it. */
export function playerCalls(queryClient: QueryClient) {
  // Mutations, so that an expired session leads to the sign-in page and what
  // is saved offline goes out once there is a connection again.
  const place = new MutationObserver(queryClient, {
    mutationFn: async ({
      fileId,
      body,
    }: {
      fileId: string;
      body: ReturnType<typeof placeBody>;
    }) => {
      try {
        const position = await unwrap(
          api.reading.positions[":fileId"].$put(
            { param: { fileId }, json: body },
            lasting,
          ),
        );
        queryClient.setQueryData(positionQuery(fileId).queryKey, position);
        return position;
      } catch (error) {
        ignoreUnlessUnauthorized(error);
      }
    },
  });

  const progress = new MutationObserver(queryClient, {
    mutationFn: async ({
      bookId,
      date,
      time,
      id,
    }: {
      bookId: string;
      date: string;
      time: number;
      id: string;
    }) => {
      try {
        await unwrap(
          api.reading.books[":bookId"].progress.$post(
            {
              param: { bookId },
              json: { date, time, id, automatic: true },
            },
            lasting,
          ),
        );
      } catch (error) {
        // A refusal is expected, for example after the status changed.
        ignoreUnlessUnauthorized(error);
      }
      void refreshReading(queryClient);
    },
  });

  type Back = { bookId: string; date: string; time: number; duration: number };
  /** The last one on its way, which the reading known here does not show yet. */
  let goingBack: Back | null = null;
  const progressBack = new MutationObserver(queryClient, {
    // One after the other, so that the last place is the one that stays.
    scope: { id: "player-progress-back" },
    mutationFn: async (back: Back) => {
      const { bookId, date, time, duration } = back;
      try {
        await logPlace(bookId, { date, time }, { pageCount: null, duration });
      } catch (error) {
        ignoreUnlessUnauthorized(error);
      }
      await refreshReading(queryClient);
      if (goingBack === back) goingBack = null;
    },
  });

  const settings = new MutationObserver(queryClient, {
    // One after the other, so that an older answer never comes last.
    scope: { id: "player-settings" },
    mutationFn: async (changes: StampedSettings) => {
      try {
        const { settings, serverTime } = await unwrap(
          api.account["player-settings"].$patch({ json: changes }, lasting),
        );
        const stored = {
          settings,
          offset: serverTime - Date.now(),
        } as ServerSettings;
        queryClient.setQueryData(playerSettingsQuery.queryKey, stored);
        return stored;
      } catch (error) {
        ignoreUnlessUnauthorized(error);
      }
    },
  });

  return {
    saveSettings: settings.mutate,
    book: (bookId: string) => queryClient.fetchQuery(bookQuery(bookId)),
    audiobook: (fileId: string) =>
      queryClient.fetchQuery({ ...audiobookQuery(fileId), ...fresh }),
    place: (fileId: string, options?: { retry: false }) =>
      queryClient.fetchQuery({
        ...positionQuery(fileId),
        ...fresh,
        ...options,
      }),
    reading: (bookId: string) =>
      queryClient.fetchQuery({ ...myReadingQuery(bookId), ...fresh }),
    /** The status as the app knows it, without asking. */
    knownStatus: (bookId: string) =>
      queryClient.getQueryData(myReadingQuery(bookId).queryKey)?.current
        ?.status,
    /** Takes the progress back along with a player moved from `from`, if it goes along. */
    takeProgressBack: (from: number, back: Back) => {
      const { bookId } = back;
      const current = queryClient.getQueryData(
        myReadingQuery(bookId).queryKey,
      )?.current;
      if (current?.status !== "reading" || current.time === null) return;
      const reached =
        goingBack?.bookId === bookId ? goingBack.time : current.time;
      if (!goesBackWithPlayer(reached, from, back.time)) return;
      goingBack = back;
      void progressBack.mutate(back).catch(() => {});
    },
    savePlace: place.mutate,
    logProgress: progress.mutate,
  };
}

export type PlayerCalls = ReturnType<typeof playerCalls>;
