import { router, useIsFocused } from "expo-router";
import { useEffect, useRef } from "react";
import type { DownloadTarget } from "../../data/downloads.ts";
import { downloadOrExplain } from "../downloads/actions.ts";
import { downloadedFileUri } from "../downloads/files.ts";
import { readerBusy, readerRequested } from "./reader-session.ts";

export const readerDevice: { opensPdf: boolean } = {
  opensPdf: process.env.EXPO_OS === "ios",
};

/** Opens a file in the reader, downloading it first when needed; opens only if the calling screen is still in front. */
export function useOpenFile() {
  const focused = useRef(false);
  focused.current = useIsFocused();
  // A popped native-stack screen unmounts without rendering unfocused first.
  useEffect(
    () => () => {
      focused.current = false;
    },
    [],
  );

  const open = ({ bookId, fileId }: DownloadTarget) => {
    if (readerBusy()) return;
    readerRequested();
    router.push({ pathname: "/read", params: { bookId, fileId } });
  };

  return async (file: DownloadTarget) => {
    if (file.format === "audio") return;
    if (downloadedFileUri(file.fileId) !== null) return open(file);
    const result = await downloadOrExplain(file);
    if (result === "downloaded" && focused.current) open(file);
  };
}
