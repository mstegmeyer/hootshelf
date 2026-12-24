import { type NativeModuleType, requireNativeModule } from "expo";

/** Total progression (0–1) at the first and the last visible point. */
export type VisibleRange = { start: number; end: number };

/** The text an EPUB's page shows, in its file's `textContent`, with what surrounds it. */
export type ShownText = {
  href: string;
  before: string;
  text: string;
  after: string;
};

type ReaderSupportModule = NativeModuleType<{
  onCenterTap(): void;
  onVisibleRange(range: VisibleRange): void;
  onPage(page: ShownText): void;
}> & { deviceAppearance(): Promise<"light" | "dark"> };

// Looked up in each call, not at import, so that a build without the module
// starts.
const readerSupport = () =>
  requireNativeModule<ReaderSupportModule>("ReaderSupport");

export function onCenterTap(listener: () => void): { remove(): void } {
  return readerSupport().addListener("onCenterTap", listener);
}

export function onVisibleRange(listener: (range: VisibleRange) => void): {
  remove(): void;
} {
  return readerSupport().addListener("onVisibleRange", listener);
}

export function onPage(listener: (page: ShownText) => void): {
  remove(): void;
} {
  return readerSupport().addListener("onPage", listener);
}

/** The device's own appearance. */
export function deviceAppearance(): Promise<"light" | "dark"> {
  return readerSupport().deviceAppearance();
}
