import { requireNativeView } from "expo";
import type { ViewProps } from "react-native";

/**
 * A view that keeps the touches landing in it from the sheet's swipe to
 * dismiss and from scrolling, for a slider inside one. From
 * `modules/touch-hold`; a plain view on Android.
 */
export const TouchHold = requireNativeView<ViewProps>("TouchHold");
