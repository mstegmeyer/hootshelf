import { requireNativeModule } from "expo";
import { File } from "expo-file-system";
import { DeviceEventEmitter } from "react-native";
import type { ShownText } from "../../data/reader-marks.ts";
import { type Viewport, visibleRangeOf } from "./viewport.ts";

export type VisibleRange = { start: number; end: number };

export type { ShownText };

export type ReaderSelection = {
  action: "highlight" | "note";
  href: string;
  text: string;
  start: number;
  end: number;
};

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

export function onPage(listener: (page: ShownText) => void): {
  remove(): void;
} {
  return DeviceEventEmitter.addListener("HootshelfReaderPage", listener);
}

export function onSelection(listener: (selection: ReaderSelection) => void): {
  remove(): void;
} {
  return DeviceEventEmitter.addListener("HootshelfReaderSelection", listener);
}

const readerSupport = () =>
  requireNativeModule<{
    deviceAppearance(): Promise<"light" | "dark">;
    shareFile(contentUri: string, mimeType: string): Promise<void>;
  }>("ReaderSupport");

export function deviceAppearance(): Promise<"light" | "dark"> {
  return readerSupport().deviceAppearance();
}

export function shareMarkdown(uri: string) {
  return readerSupport().shareFile(new File(uri).contentUri, "text/markdown");
}
