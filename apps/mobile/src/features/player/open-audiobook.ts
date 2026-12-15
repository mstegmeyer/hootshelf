import { toIsoDate } from "@hootshelf/core";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import type { DownloadTarget } from "../../data/downloads.ts";
import { setReadingStatus } from "../../data/queue.ts";
import { useDownloadThenOpen } from "../reading/download-then-open.ts";
import { useReadingRefusal } from "../reading/refusal.ts";
import { askStartQuestion } from "../reading/tracking.ts";
import { saveChange } from "../sync/save-change.ts";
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
  const refusalMessage = useReadingRefusal();
  const playing = usePlayerSession();
  const downloadThenOpen = useDownloadThenOpen();

  const play = async (file: DownloadTarget, from?: number) => {
    try {
      await openPlayer({ ...file, from });
    } catch {
      // The system refused the audio engine, for example during a call.
      Alert.alert(t("common:errors.generic"));
      return;
    }
    if (playerIsOpen()) router.push("/player");
  };

  const startListening = (file: DownloadTarget, again: boolean) => {
    const refused = saveChange((db, actor) =>
      setReadingStatus(db, actor, {
        bookId: file.bookId,
        status: "reading",
        date: toIsoDate(new Date()),
      }),
    );
    if (refused) Alert.alert(refusalMessage(refused));
    else void play(file, again ? 0 : undefined);
  };

  const ask = (file: DownloadTarget) => {
    const asked = askStartQuestion(
      file.bookId,
      {
        title: {
          start: t("audiobooks:player.question.start"),
          again: t("audiobooks:player.question.again"),
          pickUp: t("audiobooks:player.question.pickUp"),
        },
        text: {
          start: t("audiobooks:player.question.startText"),
          again: t("audiobooks:player.question.againText"),
          pickUp: t("audiobooks:player.question.startText"),
        },
        start: {
          start: t("audiobooks:player.startListening"),
          again: t("audiobooks:player.listenAgain"),
          pickUp: t("audiobooks:player.pickUp"),
        },
        justLooking: t("audiobooks:player.justLooking"),
      },
      (kind) => startListening(file, kind === "again"),
      () => void play(file),
    );
    if (!asked) void play(file);
  };

  return async (file: DownloadTarget) => {
    // Open already: the button pauses it, or resumes it in place.
    if (playing?.fileId === file.fileId && !playing.failed) {
      return togglePlay();
    }
    if (playing?.fileId === file.fileId) return void router.push("/player");
    return downloadThenOpen(file, ask);
  };
}
