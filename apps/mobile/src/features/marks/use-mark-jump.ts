import { markPlace } from "@hootshelf/core";
import { router } from "expo-router";
import type { Mark } from "../../data/marks.ts";
import { canPlayNow } from "../player/open-audiobook.ts";
import { jumpToMark, openPlayer } from "../player/player-session.ts";
import { useOpenFile } from "../reader/open-file.ts";

type File = { id: string; format: string; size: number };

/**
 * What a tap on a mark does: opens the book there; undefined where its file
 * is gone. `leave` closes the sheet first, before the player opens.
 */
export function useMarkJump(
  bookId: string,
  files: readonly File[],
  leave?: () => void,
) {
  const openFile = useOpenFile();
  return (mark: Mark) => {
    const file = files.find(({ format }) => format === mark.format);
    const place = markPlace(mark);
    if (!mark.found || !file || !place) return undefined;
    const target = {
      bookId,
      fileId: file.id,
      format: mark.format,
      size: file.size,
    };
    if (place.format !== "audio") {
      return () => void openFile(target, mark.id);
    }
    const at = mark.time ?? 0;
    return async () => {
      if (!(await canPlayNow(target.fileId))) return;
      await openPlayer(target);
      jumpToMark(at);
      leave?.();
      router.push("/player");
    };
  };
}
