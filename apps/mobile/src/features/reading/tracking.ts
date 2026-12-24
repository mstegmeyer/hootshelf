import { syncPositions } from "../../data/positions.ts";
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
