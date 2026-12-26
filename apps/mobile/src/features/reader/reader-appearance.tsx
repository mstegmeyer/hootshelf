import { requireNativeView } from "expo";
import type { ViewProps } from "react-native";

/**
 * Wraps a system control on a sheet over an open book, so that iOS draws it for
 * the reader's theme. Drawn for a dark device, a switch that is off is white on
 * a light sheet, whatever colour its track is given. `dark` left out follows
 * the device. From `modules/reader-support`; a plain view on Android, where the
 * control's own colours are enough.
 */
export const ReaderAppearance = requireNativeView<
  ViewProps & { dark?: boolean | undefined }
>("ReaderSupport");
