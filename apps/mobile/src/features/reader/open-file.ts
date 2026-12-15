import { router } from "expo-router";
import type { DownloadTarget } from "../../data/downloads.ts";
import { useDownloadThenOpen } from "../reading/download-then-open.ts";
import { readerBusy, readerRequested } from "./reader-session.ts";

export const readerDevice: { opensPdf: boolean } = {
  opensPdf: process.env.EXPO_OS === "ios",
};

/** Opens a file in the reader, downloading it first when needed; opens only if the calling screen is still in front. */
export function useOpenFile() {
  const downloadThenOpen = useDownloadThenOpen();

  const open = ({ bookId, fileId }: DownloadTarget) => {
    if (readerBusy()) return;
    readerRequested();
    router.push({ pathname: "/read", params: { bookId, fileId } });
  };

  return async (file: DownloadTarget) => {
    if (file.format === "audio") return;
    return downloadThenOpen(file, open);
  };
}
