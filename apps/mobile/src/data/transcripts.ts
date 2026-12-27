import type { InferResponseType } from "hono/client";
import { createApi } from "./api.ts";
import { findBookFileSha256, findDownload } from "./downloads.ts";
import type { LocalDb } from "./schema.ts";
import { type Answer, apiErrorOf, reach, type Server } from "./sync.ts";

type Api = ReturnType<typeof createApi>;

/** A transcript's lines as the server gives them; a downloaded audiobook keeps them as this JSON. */
export type TranscriptLines = InferResponseType<
  Api["files"][":fileId"]["transcript"]["lines"]["$get"],
  200
>;

/** The lines in `text`, or null when it cannot be read or they belong to other audio than `sha256`. */
export function linesFor(text: string, sha256: string) {
  try {
    const kept = JSON.parse(text) as TranscriptLines | null;
    return kept?.sha256 === sha256 ? kept : null;
  } catch {
    return null;
  }
}

/** The audio that plays: a download can still be the one from before the audiobook was replaced. */
export const playedSha256 = (db: LocalDb, fileId: string) =>
  findDownload(db, fileId)?.sha256 ?? findBookFileSha256(db, fileId);

/**
 * Whether a line that the server found is at its place in the audio that plays
 * here. Servers up to 0.9.0 do not say which audio it is from: the latest.
 */
export const isInPlayedAudio = (
  db: LocalDb,
  { fileId, sha256 }: { fileId: string; sha256?: string },
) => playedSha256(db, fileId) === (sha256 ?? findBookFileSha256(db, fileId));

/** Only the API can say so: a proxy answers with 404 too while the server restarts. */
const isMissing = async (res: Answer) =>
  res.status === 404 && (await apiErrorOf(res))?.code === "not_found";

/**
 * The server's lines when they are others than those `kept`, which about 1 MB
 * is asked for only then. "none" when the audiobook has no transcript,
 * "unknown" when the server did not say. While a transcript grows, someone who
 * listens far ahead of it, at `time`, needs the new lines only once they get
 * there.
 */
export async function latestLines(
  server: Server,
  fileId: string,
  kept: TranscriptLines | null,
  time = 0,
): Promise<TranscriptLines | "same" | "none" | "unknown"> {
  const answer = await reach(server, async (fetchLimited) => {
    const { transcript } = createApi(server.baseUrl, server.token, fetchLimited)
      .files[":fileId"];
    const param = { fileId };
    const state = await transcript.$get({ param });
    if (await isMissing(state)) return "none";
    if (!state.ok) return "unknown";
    const { transcript: found } = await state.json();
    if (found === null) return "none";
    const { createdAt, until } = found;
    const isFarAhead = until !== null && until <= time;
    if (kept?.createdAt === createdAt && (kept.until === until || isFarAhead)) {
      return "same";
    }
    const lines = await transcript.lines.$get({ param });
    if (await isMissing(lines)) return "none";
    return lines.ok ? await lines.json() : "unknown";
  });
  return answer ?? "unknown";
}
