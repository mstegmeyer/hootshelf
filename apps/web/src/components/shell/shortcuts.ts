export type Shortcut = "find" | "toggle" | "back" | "forward";

/** The parts of a keydown event and its surroundings that decide a shortcut. */
export type KeyPress = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  repeat: boolean;
  defaultPrevented: boolean;
  /** The element that has the focus (the event's target). */
  target: { tagName: string; isContentEditable: boolean } | null;
  /** Whether a dialog, menu or listbox is open anywhere on the page. */
  overlayOpen: boolean;
  /** Whether the large player is open, which the search is behind. */
  inPlayer?: boolean;
};

export type ShortcutContext = {
  /** Whether the player has a book open. */
  playerOpen: boolean;
  /** Command takes the place of Ctrl there. */
  mac?: boolean;
};

export const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

const typing = new Set(["INPUT", "TEXTAREA", "SELECT"]);
const activates = new Set(["BUTTON", "A", "SUMMARY"]);

/** Which shortcut a key press triggers, or `null` when it keeps its normal meaning. */
export function shortcutFor(
  press: KeyPress,
  { playerOpen, mac = false }: ShortcutContext,
): Shortcut | null {
  if (press.defaultPrevented) return null;
  const command = mac ? press.metaKey : press.ctrlKey;
  if (command && !press.altKey && !press.shiftKey) {
    const isCovered = press.overlayOpen || press.inPlayer;
    return press.key.toLowerCase() === "k" && !isCovered ? "find" : null;
  }
  if (press.ctrlKey || press.metaKey || press.altKey) return null;
  const { target } = press;
  if (target) {
    if (typing.has(target.tagName) || target.isContentEditable) return null;
  }
  if (press.overlayOpen) return null;
  const key = press.key.length === 1 ? press.key.toLowerCase() : press.key;
  // Some layouts need Shift for `/` (and then Shift+/ is `?`), so `/` counts
  // whatever Shift does; `?` keeps its meaning.
  if (key === "/") return press.inPlayer ? null : "find";
  if (!playerOpen || press.shiftKey) return null;
  if (key === " ") {
    // Space presses a focused button or link, and holding it must not repeat.
    if (target && (activates.has(target.tagName) || press.repeat)) return null;
    return "toggle";
  }
  if (key === "k") return "toggle";
  if (key === "ArrowLeft" || key === "j") return "back";
  if (key === "ArrowRight" || key === "l") return "forward";
  return null;
}

/** Reads what `shortcutFor` needs from a keydown event of the page. */
export function keyPressOf(event: KeyboardEvent): KeyPress {
  const target = event.target instanceof HTMLElement ? event.target : null;
  return {
    key: event.key,
    ctrlKey: event.ctrlKey,
    metaKey: event.metaKey,
    altKey: event.altKey,
    shiftKey: event.shiftKey,
    repeat: event.repeat,
    defaultPrevented: event.defaultPrevented,
    target,
    // The large player takes the player's keys, what opens over it does not.
    overlayOpen:
      document.querySelector(
        '[role="dialog"]:not([data-player-full]), [role="menu"], [role="listbox"]',
      ) !== null,
    inPlayer: document.querySelector("[data-player-full][role]") !== null,
  };
}
