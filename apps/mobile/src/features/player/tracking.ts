import { toIsoDate } from "@hootshelf/core";
import { randomUUID } from "expo-crypto";
import { placeOf } from "../../data/player-rules.ts";
import { savePosition, syncPositions } from "../../data/positions.ts";
import { logTimeReached } from "../../data/queue.ts";
import { dataChanged } from "../../data/version.ts";
import { localDb } from "../../local-db.ts";
import { getSession } from "../session/session.ts";
import { refresh } from "../sync/refresh.ts";

type Listening = {
  bookId: string;
  fileId: string;
  duration: number;
};

let logged = false;

/** Keeps where the person is for the next exchange with the server. */
export function savePlace({ fileId, duration }: Listening, time: number) {
  savePosition(localDb, fileId, placeOf(time, duration));
}

/** Logs the time reached while the person is listening to the book. */
export function logProgress({ bookId }: Listening, time: number) {
  const userId = getSession().user?.id;
  if (!userId) return;
  const id = logTimeReached(
    localDb,
    { userId, newId: randomUUID },
    { bookId, date: toIsoDate(new Date()), time: Math.round(time) },
  );
  if (id !== null) logged = true;
}

/** Tells subscribers and the server of progress logged since the last call. */
export function sendLogged() {
  if (!logged) return;
  logged = false;
  dataChanged();
  void refresh();
}

/** Drops the mark of progress logged, when the phone's copy is emptied. */
export function forgetLogged() {
  logged = false;
}

export function sendPositions() {
  const { server, token } = getSession();
  if (server && token) void syncPositions(localDb, { baseUrl: server, token });
}
