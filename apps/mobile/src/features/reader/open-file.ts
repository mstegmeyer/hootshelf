import { router } from "expo-router";
import type { DownloadTarget } from "../../data/downloads.ts";
import { useDownloadThenOpen } from "../reading/download-then-open.ts";
import { readerBusy, readerRequested } from "./reader-session.ts";

/** Opens a file in the reader, downloading it first when needed; opens only if the calling screen is still in front. */
export function useOpenFile() {
  const downloadThenOpen = useDownloadThenOpen();

  const open = ({ bookId, fileId }: DownloadTarget, markId?: string) => {
    if (readerBusy()) return;
    readerRequested();
    const route = {
      pathname: "/read",
      params: { bookId, fileId, markId },
    } as const;
    // From the list of bookmarks, the reader takes the list's place.
    if (markId) router.replace(route);
    else router.push(route);
  };

  /** With `markId`, the reader goes on to that bookmark. */
  return async (file: DownloadTarget, markId?: string) => {
    if (file.format === "audio") return;
    return downloadThenOpen(file, (target) => open(target, markId));
  };
}
