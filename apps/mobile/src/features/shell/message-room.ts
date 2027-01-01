import { useEffect, useRef, useState } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";

export type OnScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => void;

/** How far from the window's lower edge the message at the bottom reaches. */
let reaches = 0;
const listeners = new Set<() => void>();

/** Called by a message as long as it stands at the bottom; returns its end. */
export function takeRoom(upTo: number) {
  const set = (next: number) => {
    reaches = next;
    for (const listener of listeners) listener();
  };
  set(upTo);
  return () => set(0);
}

const wantedBelow = (pageEnd: number) => Math.max(0, reaches - pageEnd);

/**
 * The room below a page whose message `wanted` another height. A page would
 * move by itself if it lost room into which it is scrolled: `beyond` is how far
 * it could be scrolled on without any, negative once it is further.
 */
export const nextRoom = (room: number, wanted: number, beyond: number) =>
  wanted >= room || beyond + wanted >= 0 ? wanted : room;

/**
 * The room a scrolled page leaves below its last row, so that the row can be
 * scrolled out from under a message at the bottom. `pageEnd` is how far above
 * the window's lower edge the page ends by itself. `scroll` goes to its
 * scroll view, `onScroll` is another listener for that.
 */
export function useMessageRoom(pageEnd: number, onScroll?: OnScroll) {
  const [room, setRoom] = useState(0);
  const beyond = useRef(Number.POSITIVE_INFINITY);

  useEffect(() => {
    const settle = () =>
      setRoom((before) =>
        nextRoom(before, wantedBelow(pageEnd), beyond.current),
      );
    settle();
    listeners.add(settle);
    return () => {
      listeners.delete(settle);
    };
  }, [pageEnd]);

  const scrolled: OnScroll = (event) => {
    const { contentSize, layoutMeasurement, contentOffset } = event.nativeEvent;
    beyond.current =
      contentSize.height - room - layoutMeasurement.height - contentOffset.y;
    if (room > 0) {
      setRoom(nextRoom(room, wantedBelow(pageEnd), beyond.current));
    }
    onScroll?.(event);
  };
  return { room, scroll: { onScroll: scrolled, scrollEventThrottle: 16 } };
}
