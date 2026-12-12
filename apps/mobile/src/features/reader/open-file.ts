import { router, useIsFocused } from "expo-router";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import type { DownloadTarget } from "../../data/downloads.ts";
import { startDownload } from "../downloads/downloads.ts";
import { downloadedFileUri } from "../downloads/files.ts";
import { refresh } from "../sync/refresh.ts";
import { readerBusy, readerRequested } from "./reader-session.ts";

export const readerAvailable = process.env.EXPO_OS === "ios";
export const readerDevice: { opensPdf: boolean } = {
  opensPdf: process.env.EXPO_OS === "ios",
};

/** Opens a file in the reader, downloading it first when needed; opens only if the calling screen is still in front. */
export function useOpenFile() {
  const { t } = useTranslation("common");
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
    if (downloadedFileUri(file.fileId) !== null) return open(file);
    const result = await startDownload(file);
    if (result === "downloaded") {
      if (focused.current) open(file);
    } else if (result === "unreachable") {
      refresh();
      Alert.alert(t("errors.network"));
    } else if (result === "refused") {
      Alert.alert(t("errors.generic"));
    }
  };
}
