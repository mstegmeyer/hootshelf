import { Image } from "expo-image";
import { type AndroidSymbol, SymbolView } from "expo-symbols";
import { useColors } from "../../use-colors.ts";

const androidSymbols = {
  "chevron.backward": "arrow_back",
  "chevron.down": "keyboard_arrow_down",
  xmark: "close",
  "arrow.clockwise": "refresh",
  "list.bullet": "toc",
  "text.alignleft": "notes",
  magnifyingglass: "search",
  checkmark: "check",
  ellipsis: "more_vert",
  "play.fill": "play_arrow",
  "pause.fill": "pause",
  // "replay" carries no number: `SkipButton` writes it on.
  "gobackward.10": "replay",
  "gobackward.15": "replay",
  "gobackward.30": "replay",
  "gobackward.45": "replay",
  "gobackward.60": "replay",
  "goforward.10": "replay",
  "goforward.15": "replay",
  "goforward.30": "replay",
  "goforward.45": "replay",
  "goforward.60": "replay",
  "moon.zzz": "bedtime",
  speedometer: "speed",
  minus: "remove",
  plus: "add",
  bolt: "flash_off",
  "bolt.fill": "flash_on",
  headphones: "headphones",
  icloud: "cloud",
  "checkmark.circle.fill": "check_circle",
  "book.closed": "book",
  "books.vertical": "library_books",
  ipad: "tablet",
  "arrow.up.right": "arrow_outward",
  mappin: "location_on",
  bookmark: "bookmark",
  "bookmark.fill": "bookmark_added",
  book: "menu_book",
  "checkmark.circle": "check_circle",
  "stop.circle": "stop_circle",
  timer: "timer",
  "exclamationmark.triangle.fill": "warning",
  target: "track_changes",
  "square.and.arrow.up": "share",
  "square.and.pencil": "edit",
  "barcode.viewfinder": "barcode_scanner",
  trash: "delete",
  "wifi.slash": "wifi_off",
  "clock.arrow.circlepath": "schedule",
  "exclamationmark.triangle": "warning",
  "exclamationmark.circle": "error",
  "exclamationmark.arrow.triangle.2.circlepath": "sync_problem",
  "arrow.down.circle": "arrow_circle_down",
  "person.2": "group",
  "person.badge.key": "manage_accounts",
  "server.rack": "dns",
  bell: "notifications",
  calendar: "calendar_today",
  "note.text": "sticky_note_2",
  "mappin.and.ellipse": "location_on",
  tag: "sell",
  pencil: "edit",
  "tray.and.arrow.down": "download",
  "person.crop.circle": "account_circle",
  "person.badge.plus": "person_add",
  iphone: "smartphone",
  lock: "lock",
  "info.circle": "info",
  "doc.on.doc": "content_copy",
  heart: "favorite",
  shippingbox: "package_2",
  "hand.raised": "privacy_tip",
  "arrow.left.arrow.right": "swap_horiz",
  "slider.horizontal.3": "tune",
  "rectangle.portrait.and.arrow.right": "logout",
  "line.3.horizontal": "drag_handle",
} as const satisfies Record<string, AndroidSymbol>;

export type SymbolName = keyof typeof androidSymbols;

// iOS reads a symbol's own name ("scan barcode") into the label of its button.
const unread = {
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const;

/**
 * An SF Symbol on iOS, the matching Material symbol on Android. No screen reader
 * hears of it: what holds it says the words.
 */
export function PlatformSymbol({
  name,
  size,
  color: givenColor,
  contain = false,
}: {
  name: SymbolName;
  size: number;
  color?: string;
  /** Fit a symbol that is not square into the size instead of filling it. */
  contain?: boolean;
}) {
  const colors = useColors();
  const color = givenColor ?? colors.ink;
  if (process.env.EXPO_OS === "android") {
    const symbol = androidSymbols[name];
    const mirrored = symbol === "replay" && name.startsWith("goforward");
    return (
      <SymbolView
        {...unread}
        name={{ android: symbol }}
        size={size}
        tintColor={color}
        style={mirrored && { transform: [{ scaleX: -1 }] }}
      />
    );
  }
  return (
    <Image
      {...unread}
      source={`sf:${name}`}
      tintColor={color}
      contentFit={contain ? "contain" : undefined}
      style={{ width: size, height: size }}
    />
  );
}
