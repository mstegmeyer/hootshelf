import { useRouter, useRouterState } from "@tanstack/react-router";
import { useCallback, useEffect, useRef } from "react";

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** The large player is open over the page. */
    player?: boolean;
  }
}

/**
 * Whether the large player is open, which is an entry of its own in the
 * history: Back closes it, and closing it in any other way takes the entry out.
 */
export function useFullPlayer() {
  const router = useRouter();
  const isOpen = useRouterState({
    select: (state) => state.location.state.player === true,
  });
  const isClosing = useRef(false);
  if (!isOpen) isClosing.current = false;

  const open = useCallback(() => {
    if (router.history.location.state.player) return;
    void router.navigate({
      to: ".",
      search: true,
      hash: true,
      state: (previous) => ({ ...previous, player: true }),
      resetScroll: false,
    });
  }, [router]);
  const close = useCallback(() => {
    // Going back takes a moment, and twice would leave the page as well.
    if (isClosing.current || !router.history.location.state.player) return;
    isClosing.current = true;
    router.history.back();
  }, [router]);
  return { isOpen, open, close };
}

/**
 * Takes the large player's entry out where there is no player to show: after a
 * reload, and when the audiobook goes while it is open.
 */
export function useLeaveFullPlayer(isPlaying: boolean) {
  const { isOpen, close } = useFullPlayer();
  const wasPlaying = useRef(isPlaying);
  useEffect(() => {
    if (wasPlaying.current && !isPlaying) close();
    wasPlaying.current = isPlaying;
  }, [isPlaying, close]);
  const opened = useRef(isOpen);
  useEffect(() => {
    if (opened.current) close();
    opened.current = false;
  }, [close]);
}
