import { requireNativeView } from "expo";
import type { ViewProps } from "react-native";

/**
 * A view that keeps the touches landing in it from the sheet's swipe to
 * dismiss, the swipe back and from scrolling, for a slider inside one.
 * `sideways` keeps only those that move that way, so that the page still
 * scrolls. From `modules/touch-hold`; a plain view on Android.
 */
export const TouchHold = requireNativeView<ViewProps & { sideways?: boolean }>(
  "TouchHold",
);
