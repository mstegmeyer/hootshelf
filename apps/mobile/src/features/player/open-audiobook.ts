import { getNetworkStateAsync } from "expo-network";
import { router } from "expo-router";
import { t } from "i18next";
import { Alert } from "react-native";
import type { DownloadTarget } from "../../data/downloads.ts";
import { needsConnection } from "../../data/track-source.ts";
import { localDb } from "../../local-db.ts";
import {
  jumpToMark,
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

/** Whether the audiobook can play now; tells the person when it cannot without a connection. */
export async function canPlayNow(fileId: string) {
  // Unknown counts as connected: the player says it when it has to wait.
  const { isConnected } = await getNetworkStateAsync().catch(
    () => ({ isConnected: undefined }) as const,
  );
  if (!needsConnection(localDb, fileId, isConnected !== false)) return true;
  Alert.alert(t("errors.network", { ns: "common" }));
  return false;
}

/**
 * Plays an audiobook from a found line, `leadMs` before it, and keeps the way
 * back. False when it does not play, which the person has been told then.
 */
export async function playFrom(
  file: { fileId: string; bookId: string },
  at: number,
  leadMs: number,
) {
  if (!(await canPlayNow(file.fileId))) return false;
  try {
    await openPlayer(file);
  } catch {
    // The system refused the audio engine, for example during a call.
    Alert.alert(t("errors.generic", { ns: "common" }));
    return false;
  }
  jumpToMark(at, leadMs);
  return playerIsOpen();
}

/** Opens an audiobook in the player, which streams it when it is not on the device; the counterpart of `useOpenFile`. */
export function useOpenAudiobook() {
  const playing = usePlayerSession();

  const play = async (file: DownloadTarget) => {
    if (!(await canPlayNow(file.fileId))) return;
    try {
      await openPlayer(file);
    } catch {
      // The system refused the audio engine, for example during a call.
      Alert.alert(t("errors.generic", { ns: "common" }));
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
    return play(file);
  };
}
