import { Alert } from "react-native";
import { syncPositions } from "../../data/positions.ts";
import {
  answerJustLooking,
  readerQuestion,
} from "../../data/reader-question.ts";
import { dataChanged } from "../../data/version.ts";
import { localDb } from "../../local-db.ts";
import { getSession, onSessionReset } from "../session/session.ts";
import { refresh } from "../sync/refresh.ts";

let logged = false;

// Progress logged before the phone's copy is emptied went with it.
onSessionReset(() => {
  logged = false;
});

/** Notes that progress was logged, for the next `sendLogged`. */
export function markLogged() {
  logged = true;
}

/** Tells subscribers and the server of progress logged since the last call. */
export function sendLogged() {
  if (!logged) return;
  logged = false;
  dataChanged();
  void refresh();
}

/** Exchanges the reading positions with the server, when signed in; never rejects. */
export async function sendPositions() {
  const { server, token } = getSession();
  if (!server || !token) return;
  await syncPositions(localDb, { baseUrl: server, token }).catch(() => {});
}

export type StartQuestion = NonNullable<ReturnType<typeof readerQuestion>>;

export type StartQuestionLabels = {
  title: Record<StartQuestion, string>;
  text: Record<StartQuestion, string>;
  start: Record<StartQuestion, string>;
  justLooking: string;
};

/**
 * Asks "start, again or pick up" for a book not yet being read; answers
 * whether it asked. "Just looking" is remembered, then `onJustLooking` runs.
 */
export function askStartQuestion(
  bookId: string,
  labels: StartQuestionLabels,
  onStart: (kind: StartQuestion) => void,
  onJustLooking?: () => void,
): boolean {
  const userId = getSession().user?.id ?? "";
  const kind = readerQuestion(localDb, userId, bookId);
  if (!kind) return false;
  Alert.alert(labels.title[kind], labels.text[kind], [
    {
      text: labels.justLooking,
      style: "cancel",
      onPress: () => {
        answerJustLooking(localDb, userId, bookId);
        onJustLooking?.();
      },
    },
    {
      text: labels.start[kind],
      isPreferred: true,
      onPress: () => onStart(kind),
    },
  ]);
  return true;
}
