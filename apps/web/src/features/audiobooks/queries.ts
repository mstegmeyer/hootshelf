import { queryOptions } from "@tanstack/react-query";
import { ApiError, api, unwrap } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import type { BookDetail, FileDetail } from "../books/queries";
import type { ServerSettings } from "./player-settings";

/** The book's audiobook: its one file of format "audio", if it has one. */
export const audiobookOf = (book: BookDetail): FileDetail | undefined =>
  book.files.find((file) => file.format === "audio");

/** Whether `fileId` is an audio file of the book whose files are missing on disk. */
export const isAudioFileMissing = (
  files: Pick<FileDetail, "id" | "format" | "missing">[],
  fileId: string,
): boolean =>
  files.some(
    (file) => file.id === fileId && file.format === "audio" && file.missing,
  );

/** Whether `fileId` is a present audio file of the book that can be played. */
export const hasPlayableAudioFile = (
  files: Pick<FileDetail, "id" | "format" | "missing">[],
  fileId: string,
): boolean =>
  files.some(
    (file) => file.id === fileId && file.format === "audio" && !file.missing,
  );

/** The tracks and chapters of a stored audiobook. */
export const audiobookQuery = (fileId: string) =>
  queryOptions({
    queryKey: queryKeys.audiobooks.detail(fileId),
    queryFn: () =>
      unwrap(api.files[":fileId"].tracks.$get({ param: { fileId } })),
  });

/** The signed-in person's place in the audiobook, `null` before they have one. */
export const positionQuery = (fileId: string) =>
  queryOptions({
    queryKey: queryKeys.reading.position(fileId),
    queryFn: async () => {
      try {
        return await unwrap(
          api.reading.positions[":fileId"].$get({ param: { fileId } }),
        );
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
  });

/** The person's player settings as the server has them. */
export const playerSettingsQuery = queryOptions({
  queryKey: queryKeys.playerSettings,
  queryFn: async () => {
    const { settings, serverTime } = await unwrap(
      api.account["player-settings"].$get(),
    );
    return { settings, offset: serverTime - Date.now() } as ServerSettings;
  },
  staleTime: 0,
});
