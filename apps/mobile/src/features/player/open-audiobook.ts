import { getNetworkStateAsync } from "expo-network";
import { router } from "expo-router";
import { t } from "i18next";
import type { DownloadTarget } from "../../data/downloads.ts";
import { stillPlayable } from "../../data/open-player.ts";
import { needsConnection } from "../../data/track-source.ts";
import { isInPlayedAudio } from "../../data/transcripts.ts";
import { localDb } from "../../local-db.ts";
import { showSnackbar } from "../shell/snackbar.tsx";
import { refresh } from "../sync/refresh.ts";
import {
  getPlayerSession,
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
  showSnackbar({
    message: t("errors.network", { ns: "common" }),
    tone: "error",
  });
  return false;
}

/**
 * Plays an audiobook from a found line, `leadMs` before it, and keeps the way
 * back. False when it does not play, which the person has been told then, or
 * when another audiobook was opened in the meantime.
 */
export async function playFrom(
  file: { fileId: string; bookId: string; sha256?: string },
  at: number,
  leadMs: number,
) {
  // The server also finds lines in an audiobook that the phone does not know yet, or knows as it was.
  if (!stillPlayable(localDb, file) || !isInPlayedAudio(localDb, file)) {
    await refresh();
  }
  if (!stillPlayable(localDb, file)) {
    showSnackbar({
      message: t("errors.generic", { ns: "common" }),
      tone: "error",
    });
    return false;
  }
  if (!isInPlayedAudio(localDb, file)) {
    showSnackbar({
      message: t("outdated", { ns: "transcripts" }),
      tone: "error",
    });
    return false;
  }
  if (!(await canPlayNow(file.fileId))) return false;
  try {
    await openPlayer(file);
  } catch {
    // The system refused the audio engine, for example during a call.
    showSnackbar({
      message: t("errors.generic", { ns: "common" }),
      tone: "error",
    });
    return false;
  }
  if (getPlayerSession()?.fileId !== file.fileId) return false;
  jumpToMark(at, leadMs);
  return true;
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
      showSnackbar({
        message: t("errors.generic", { ns: "common" }),
        tone: "error",
      });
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
