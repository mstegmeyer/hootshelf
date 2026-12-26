import type { InferResponseType } from "hono/client";
import { createApi } from "./api.ts";
import { findBookFileSha256, findDownload } from "./downloads.ts";
import type { LocalDb } from "./schema.ts";
import { reach, type Server } from "./sync.ts";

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

/** The typed client leaves out the refusals that every route may answer with. */
const isMissing = (res: { status: number }) => res.status === 404;

/**
 * The server's lines when they are others than those `kept`, which about 1 MB
 * is asked for only then. "none" when the audiobook has no transcript,
 * "unknown" when the server did not say.
 */
export async function latestLines(
  server: Server,
  fileId: string,
  kept: TranscriptLines | null,
): Promise<TranscriptLines | "same" | "none" | "unknown"> {
  const answer = await reach(server, async (fetchLimited) => {
    const { transcript } = createApi(server.baseUrl, server.token, fetchLimited)
      .files[":fileId"];
    const param = { fileId };
    const state = await transcript.$get({ param });
    if (isMissing(state)) return "none";
    if (!state.ok) return "unknown";
    const { transcript: found } = await state.json();
    if (found === null) return "none";
    if (kept?.createdAt === found.createdAt && kept.until === found.until) {
      return "same";
    }
    const lines = await transcript.lines.$get({ param });
    if (isMissing(lines)) return "none";
    return lines.ok ? await lines.json() : "unknown";
  });
  return answer ?? "unknown";
}
