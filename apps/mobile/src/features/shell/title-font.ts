import { PixelRatio } from "react-native";
import { fonts } from "../../theme.ts";

// Android draws into the room only when text and room fill the box to the
// pixel, so it has to be whole pixels.
const room = PixelRatio.roundToNearestPixel(4);

/**
 * The font of a title with a line height. Android cuts off what reaches below
 * the line, as the tail of a "g" does in Literata, so the text gets room there
 * that the margin takes back from the layout.
 */
export const titleFont =
  process.env.EXPO_OS === "android"
    ? { fontFamily: fonts.title, paddingBottom: room, marginBottom: -room }
    : { fontFamily: fonts.title };
