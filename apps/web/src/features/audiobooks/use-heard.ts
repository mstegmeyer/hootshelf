import { useState } from "react";
import { usePlayer, usePlayerTime } from "./player";

/**
 * How far a book is heard, where `reported` is what the server knows: the
 * player tells it only once a minute, and after a pause it takes a moment.
 */
export function useHeard(bookId: string, reported: number) {
  const { playing, isPlaying } = usePlayer();
  const time = usePlayerTime();
  const [last, setLast] = useState({ time: 0, reported });
  const isHeard = isPlaying && playing?.bookId === bookId;
  if (isHeard && (last.time !== time || last.reported !== reported)) {
    setLast({ time, reported });
  } else if (!isHeard && last.reported !== reported) {
    setLast({ time: 0, reported });
  }
  return Math.max(last.time, reported);
}
