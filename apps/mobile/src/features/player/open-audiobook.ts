import { toIsoDate } from "@hootshelf/core";
import { router, useIsFocused } from "expo-router";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import type { DownloadTarget } from "../../data/downloads.ts";
import { setReadingStatus } from "../../data/queue.ts";
import {
  answerJustLooking,
  readerQuestion,
} from "../../data/reader-question.ts";
import { localDb } from "../../local-db.ts";
import { startDownload } from "../downloads/downloads.ts";
import { downloadedFileUri } from "../downloads/files.ts";
import { useReadingRefusal } from "../reading/refusal.ts";
import { getSession } from "../session/session.ts";
import { refresh } from "../sync/refresh.ts";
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
  const focused = useRef(false);
  focused.current = useIsFocused();
  // A popped native-stack screen unmounts without rendering unfocused first.
  useEffect(
    () => () => {
      focused.current = false;
    },
    [],
  );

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
    const userId = getSession().user?.id ?? "";
    const question = readerQuestion(localDb, userId, file.bookId);
    if (!question) return void play(file);
    const again = question === "again";
    const label = {
      start: t("audiobooks:player.startListening"),
      again: t("audiobooks:player.listenAgain"),
      pickUp: t("audiobooks:player.pickUp"),
    }[question];
    const title = {
      start: t("audiobooks:player.question.start"),
      again: t("audiobooks:player.question.again"),
      pickUp: t("audiobooks:player.question.pickUp"),
    }[question];
    const text = again
      ? t("audiobooks:player.question.againText")
      : t("audiobooks:player.question.startText");
    Alert.alert(title, text, [
      {
        text: t("audiobooks:player.justLooking"),
        style: "cancel",
        onPress: () => {
          answerJustLooking(localDb, userId, file.bookId);
          void play(file);
        },
      },
      {
        text: label,
        isPreferred: true,
        onPress: () => startListening(file, again),
      },
    ]);
  };

  return async (file: DownloadTarget) => {
    // Open already: the button pauses it, or resumes it in place.
    if (playing?.fileId === file.fileId && !playing.failed) {
      return togglePlay();
    }
    if (playing?.fileId === file.fileId) return void router.push("/player");
    if (downloadedFileUri(file.fileId) !== null) {
      return ask(file);
    }
    const result = await startDownload(file);
    if (result === "downloaded") {
      if (focused.current) ask(file);
    } else if (result === "unreachable") {
      refresh();
      Alert.alert(t("common:errors.network"));
    } else if (result === "refused") {
      Alert.alert(t("common:errors.generic"));
    }
  };
}
