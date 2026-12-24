import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import type { DownloadTarget } from "../../data/downloads.ts";
import { useDownloadThenOpen } from "../reading/download-then-open.ts";
import {
  openPlayer,
  playerIsOpen,
  togglePlay,
  usePlayerSession,
} from "./player-session.ts";

/** Whether this audiobook is playing now, so its button says "Pause". */
export function useIsListening(fileId: string) {
  const session = usePlayerSession();
  return session?.fileId === fileId && session.playing && !session.failed;
}

/** Opens an audiobook in the player, downloading it first when needed; the counterpart of `useOpenFile`. */
export function useOpenAudiobook() {
  const { t } = useTranslation(["audiobooks", "common"]);
  const playing = usePlayerSession();
  const downloadThenOpen = useDownloadThenOpen();

  const play = async (file: DownloadTarget) => {
    try {
      await openPlayer(file);
    } catch {
      // The system refused the audio engine, for example during a call.
      Alert.alert(t("common:errors.generic"));
      return;
    }
    if (playerIsOpen()) router.push("/player");
  };

  return async (file: DownloadTarget) => {
    // Open already: the button pauses it, or resumes it in place.
    if (playing?.fileId === file.fileId && !playing.failed) {
      return togglePlay();
    }
    if (playing?.fileId === file.fileId) return void router.push("/player");
    return downloadThenOpen(file, play);
  };
}
