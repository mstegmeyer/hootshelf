import { goesBackWithPlayer, toIsoDate } from "@hootshelf/core";
import { randomUUID } from "expo-crypto";
import { movePlace } from "../../data/move-place.ts";
import { placeOf } from "../../data/player-rules.ts";
import { savePosition } from "../../data/positions.ts";
import { logTimeReached } from "../../data/queue.ts";
import { getMyReading } from "../../data/reading.ts";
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

/** Takes the progress back along with the player, if it goes along. */
export function takeProgressBack(
  { bookId }: Listening,
  from: number,
  to: number,
) {
  const userId = getSession().user?.id;
  if (!userId) return;
  const current = getMyReading(localDb, userId, bookId)?.current;
  if (current?.status !== "reading" || current.time === null) return;
  const time = Math.round(Math.max(to, 0));
  if (!goesBackWithPlayer(current.time, from, time)) return;
  movePlace(
    localDb,
    { userId, newId: randomUUID },
    { bookId, date: toIsoDate(new Date()), to: { time }, last: null },
  );
  markLogged();
}
