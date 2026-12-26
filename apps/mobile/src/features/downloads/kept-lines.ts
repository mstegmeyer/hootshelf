import { File } from "expo-file-system";
import { downloadedAudiobooks } from "../../data/downloads.ts";
import { syncState } from "../../data/sync.ts";
import {
  latestLines,
  linesFor,
  playedSha256,
  type TranscriptLines,
} from "../../data/transcripts.ts";
import { localDb } from "../../local-db.ts";
import { getSession } from "../session/session.ts";
import { downloadedFileUri } from "./files.ts";

/** A downloaded audiobook's lines lie beside its tracks, so that they go with them. */
function keptFile(fileId: string) {
  const folder = downloadedFileUri(fileId);
  return folder === null ? null : new File(folder, "transcript.json");
}

/** The lines on the phone, if they belong to the audio that plays. */
export async function keptLines(
  fileId: string,
): Promise<TranscriptLines | null> {
  const sha256 = playedSha256(localDb, fileId);
  const file = keptFile(fileId);
  if (sha256 === null || !file?.exists) return null;
  return linesFor(await file.text().catch(() => ""), sha256);
}

/**
 * Asks the server for others than the lines that are `known`, for someone who
 * is at `time`, and keeps what it answers with the download, if there is one.
 */
export async function lookForLines(
  fileId: string,
  known: TranscriptLines | null,
  time?: number,
) {
  const { server, token } = getSession();
  if (server === null || token === null || !syncState(localDb).transcripts) {
    return "unknown";
  }
  const latest = await latestLines(
    { baseUrl: server, token },
    fileId,
    known,
    time,
  );
  // These are for the audiobook that replaced the one on the phone.
  if (
    typeof latest === "object" &&
    latest.sha256 !== playedSha256(localDb, fileId)
  ) {
    return "same";
  }
  try {
    const file = keptFile(fileId);
    if (latest === "none" && file?.exists) file.delete();
    if (typeof latest === "object") await file?.write(JSON.stringify(latest));
  } catch {
    // Removed in the meantime, or the phone is full: they show all the same.
  }
  return latest;
}

const looked = new Set<string>();

/** Gets a downloaded audiobook's lines, so that they are there without a connection. */
export async function keepLines(fileId: string) {
  looked.add(fileId);
  const latest = await lookForLines(fileId, await keptLines(fileId));
  if (latest === "unknown") looked.delete(fileId);
}

/** Once per launch: a transcript can be made or removed long after the download. */
export async function keepLinesOfDownloads() {
  for (const fileId of downloadedAudiobooks(localDb)) {
    if (!looked.has(fileId)) await keepLines(fileId);
  }
}
