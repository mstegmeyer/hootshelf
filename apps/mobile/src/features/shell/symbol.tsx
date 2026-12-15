import { Image } from "expo-image";
import { type AndroidSymbol, SymbolView } from "expo-symbols";
import { colors } from "../../theme.ts";

const androidSymbols = {
  "chevron.backward": "arrow_back",
  xmark: "close",
  "arrow.clockwise": "refresh",
  "list.bullet": "toc",
  magnifyingglass: "search",
  checkmark: "check",
  ellipsis: "more_vert",
  "play.fill": "play_arrow",
  "pause.fill": "pause",
  "gobackward.15": "replay",
  "goforward.30": "forward_30",
  "moon.zzz": "bedtime",
  speedometer: "speed",
  minus: "remove",
  plus: "add",
  bolt: "flash_off",
  "bolt.fill": "flash_on",
  headphones: "headphones",
  icloud: "cloud",
  "checkmark.circle.fill": "check_circle",
} as const satisfies Record<string, AndroidSymbol>;

export type SymbolName = keyof typeof androidSymbols;

/** An SF Symbol on iOS, the matching Material symbol on Android. */
export function PlatformSymbol({
  name,
  size,
  color = colors.ink,
}: {
  name: SymbolName;
  size: number;
  color?: string;
}) {
  if (process.env.EXPO_OS === "android") {
    return (
      <SymbolView
        name={{ android: androidSymbols[name] }}
        size={size}
        tintColor={color}
      />
    );
  }
  return (
    <Image
      source={`sf:${name}`}
      tintColor={color}
      style={{ width: size, height: size }}
    />
  );
}
