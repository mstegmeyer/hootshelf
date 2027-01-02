import type { NativeScrollEvent } from "react-native";

type Scrolled = Pick<
  NativeScrollEvent,
  "contentOffset" | "contentSize" | "layoutMeasurement"
>;

/**
 * Where a page goes back to as the keyboard closes that was open for one of its
 * own fields: until then it can be scrolled past its end.
 */
export function createWayBack() {
  let y = 0;
  let contentHeight = 0;
  let height = 0;
  /**
   * Where the page was touched last without a keyboard. It may rest beyond both
   * ends of its contents, which begin below a title bar and end above a tab bar.
   */
  let restedAt = 0;
  let isTypedIn = false;
  return {
    scrolled({ contentOffset, contentSize, layoutMeasurement }: Scrolled) {
      y = contentOffset.y;
      contentHeight = contentSize.height;
      height = layoutMeasurement.height;
    },
    /** Contents may grow without the page being scrolled. */
    resized(to: number) {
      contentHeight = to;
    },
    touched() {
      restedAt = y;
    },
    focused() {
      isTypedIn = true;
    },
    /** Returns where to scroll to, or null if the page can stay. */
    closes() {
      const end = Math.max(restedAt, contentHeight - height);
      const isPastEnd = isTypedIn && y > end;
      isTypedIn = false;
      return isPastEnd ? end : null;
    },
  };
}
