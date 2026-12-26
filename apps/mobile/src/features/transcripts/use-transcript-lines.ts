import { askForMoreMs, isNearTranscriptEnd } from "@hootshelf/core";
import { useEffect, useState } from "react";
import { playedSha256, type TranscriptLines } from "../../data/transcripts.ts";
import { useLocalData } from "../../use-local-data.ts";
import { keptLines, lookForLines } from "../downloads/kept-lines.ts";
import { getPlayerSession } from "../player/player-session.ts";
import { onSessionReset } from "../session/session.ts";
import { useServerReachable, useSyncState } from "../sync/refresh.ts";

/** Of the audiobook played last, so that opening the player again does not get them again. */
let last: { fileId: string; lines: TranscriptLines } | null = null;
onSessionReset(() => {
  last = null;
});

/** The lines of the audiobook in the player at `time`: those kept on the phone at once, then the server's. */
export function useTranscriptLines(
  fileId: string | undefined,
  time: number,
): TranscriptLines | null {
  const offered = useSyncState().transcripts;
  const reachable = useServerReachable();
  const sha256 = useLocalData((db) =>
    fileId === undefined ? null : playedSha256(db, fileId),
  );
  const [found, setFound] = useState(last);
  const fits = (of: typeof last) =>
    of?.fileId === fileId && of?.lines.sha256 === sha256 ? of.lines : null;
  const lines = offered ? fits(found) : null;
  const isNearEnd = isNearTranscriptEnd(lines?.until ?? null, time);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `fits` changes only with the file and its audio
  useEffect(() => {
    if (fileId === undefined || !offered) return;
    let live = true;
    const show = (lines: TranscriptLines | null) => {
      if (!live) return;
      last = lines && { fileId, lines };
      setFound(last);
    };
    const look = async () => {
      if (!fits(last)) {
        const kept = await keptLines(fileId);
        if (kept) show(kept);
      }
      if (!live || !reachable) return;
      const now = getPlayerSession()?.time;
      const latest = await lookForLines(fileId, fits(last), now);
      if (latest === "none") show(null);
      else if (typeof latest === "object") show(latest);
    };
    void look();
    const again = isNearEnd ? setInterval(look, askForMoreMs) : undefined;
    return () => {
      live = false;
      clearInterval(again);
    };
  }, [fileId, sha256, offered, reachable, isNearEnd]);

  return lines;
}
