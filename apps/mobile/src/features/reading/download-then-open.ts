import { useIsFocused } from "expo-router";
import { useEffect, useRef } from "react";
import type { DownloadTarget } from "../../data/downloads.ts";
import { downloadOrExplain } from "../downloads/actions.ts";
import { downloadedFileUri } from "../downloads/files.ts";

/** Runs `open` for a file at once when it is on the device, else after downloading it; only if the calling screen is still in front. */
export function useDownloadThenOpen() {
  const focused = useRef(false);
  focused.current = useIsFocused();
  // A popped native-stack screen unmounts without rendering unfocused first.
  useEffect(
    () => () => {
      focused.current = false;
    },
    [],
  );

  return async (file: DownloadTarget, open: (file: DownloadTarget) => void) => {
    if (downloadedFileUri(file.fileId) !== null) return open(file);
    const result = await downloadOrExplain(file);
    if (result === "downloaded" && focused.current) open(file);
  };
}
