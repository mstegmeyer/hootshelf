import { requireNativeModule } from "expo";
import { DeviceEventEmitter } from "react-native";
import { type Viewport, visibleRangeOf } from "./viewport.ts";

export type VisibleRange = { start: number; end: number };

// The patched react-native-readium sends these as device events (it is not
// an Expo module); the device's appearance comes from the local module.
export function onCenterTap(listener: () => void): { remove(): void } {
  return DeviceEventEmitter.addListener("HootshelfReaderCenterTap", listener);
}

export function onVisibleRange(listener: (range: VisibleRange) => void): {
  remove(): void;
} {
  return DeviceEventEmitter.addListener(
    "HootshelfReaderViewport",
    (viewport: Viewport) => listener(visibleRangeOf(viewport)),
  );
}

export function deviceAppearance(): Promise<"light" | "dark"> {
  return requireNativeModule<{
    deviceAppearance(): Promise<"light" | "dark">;
  }>("ReaderSupport").deviceAppearance();
}
