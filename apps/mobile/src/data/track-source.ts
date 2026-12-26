import { createApi } from "./api.ts";
import { isDownloaded } from "./downloads.ts";
import { isTransient } from "./run-slot.ts";
import type { LocalDb } from "./schema.ts";
import { reach, type Server } from "./sync.ts";

type Track = { position: number; ext: string };

export type TrackSource =
  | { from: "device"; uri: string }
  | { from: "server"; uri: string; headers: { Authorization: string } };

/**
 * Where the player gets a track of an audiobook: from the complete copy on the
 * device, else from the server; `null` when signed out without a copy.
 */
export function trackSource(
  db: LocalDb,
  session: { server: string | null; token: string | null },
  fileId: string,
  track: Track,
  uriOnDevice: (fileId: string, track: Track) => string | null,
): TrackSource | null {
  const copy = isDownloaded(db, fileId) ? uriOnDevice(fileId, track) : null;
  if (copy !== null) return { from: "device", uri: copy };
  const { server, token } = session;
  if (server === null || token === null) return null;
  return {
    from: "server",
    uri: createApi(server)
      .files[":fileId"].tracks[":position"].$url({
        param: { fileId, position: String(track.position) },
      })
      .toString(),
    headers: { Authorization: `Bearer ${token}` },
  };
}

/** Whether an audiobook cannot play for now: neither on the device nor a connection to stream it. */
export const needsConnection = (
  db: LocalDb,
  fileId: string,
  connected: boolean,
) => !connected && !isDownloaded(db, fileId);

export type TrackAnswer = "served" | "unauthorized" | "refused" | "unreachable";

const answerTimeoutMs = 10_000;

/**
 * Asks the server for the first byte of a track that does not play: the audio
 * players do not tell an expired session or a missing file from a lost
 * connection. Whatever may pass counts as unreachable.
 */
export async function askForTrack(
  server: Server,
  source: Extract<TrackSource, { from: "server" }>,
): Promise<TrackAnswer> {
  const status = await reach(
    { timeoutMs: answerTimeoutMs, ...server },
    async (fetchLimited) => {
      const res = await fetchLimited(source.uri, {
        headers: { ...source.headers, Range: "bytes=0-0" },
        credentials: "omit",
      });
      return res.status;
    },
  );
  if (status === 206) return "served";
  if (status === 401) return "unauthorized";
  const refused =
    status !== undefined &&
    status >= 400 &&
    status < 500 &&
    !isTransient(status);
  return refused ? "refused" : "unreachable";
}
