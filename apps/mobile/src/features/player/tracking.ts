import { toIsoDate } from "@hootshelf/core";
import { randomUUID } from "expo-crypto";
import { placeOf } from "../../data/player-rules.ts";
import { savePosition } from "../../data/positions.ts";
import { logTimeReached } from "../../data/queue.ts";
import { localDb } from "../../local-db.ts";
import { markLogged } from "../reading/tracking.ts";
import { getSession } from "../session/session.ts";

type Listening = {
  bookId: string;
  fileId: string;
  duration: number;
};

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
  if (id !== null) markLogged();
}
