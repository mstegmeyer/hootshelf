import { describe, expect, it } from "vitest";
import { type KeyPress, shortcutFor } from "./shortcuts.ts";

const body = { tagName: "BODY", isContentEditable: false };

function press(key: string, changes: Partial<KeyPress> = {}): KeyPress {
  return {
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    defaultPrevented: false,
    target: body,
    overlayOpen: false,
    ...changes,
  };
}

const open = { playerOpen: true };
const closed = { playerOpen: false };

describe("shortcutFor", () => {
  it("keeps the search shut behind the large player", () => {
    const inPlayer = true;
    expect(shortcutFor(press("/", { inPlayer }), open)).toBeNull();
    expect(shortcutFor(press(" ", { inPlayer }), open)).toBe("toggle");
  });

  it("maps the keys", () => {
    expect(shortcutFor(press("/"), closed)).toBe("search");
    expect(shortcutFor(press(" "), open)).toBe("toggle");
    expect(shortcutFor(press("k"), open)).toBe("toggle");
    expect(shortcutFor(press("ArrowLeft"), open)).toBe("back");
    expect(shortcutFor(press("j"), open)).toBe("back");
    expect(shortcutFor(press("ArrowRight"), open)).toBe("forward");
    expect(shortcutFor(press("l"), open)).toBe("forward");
  });

  it("takes / with Shift too, as on German keyboards, but not ?", () => {
    expect(shortcutFor(press("/", { shiftKey: true }), closed)).toBe("search");
    expect(shortcutFor(press("?", { shiftKey: true }), open)).toBeNull();
    expect(shortcutFor(press("?"), closed)).toBeNull();
  });

  it("leaves the player keys alone without an open book", () => {
    for (const key of [" ", "k", "j", "l", "ArrowLeft", "ArrowRight"]) {
      expect(shortcutFor(press(key), closed)).toBeNull();
    }
  });

  it("never fires while typing", () => {
    for (const tagName of ["INPUT", "TEXTAREA", "SELECT"]) {
      const target = { ...body, tagName };
      expect(shortcutFor(press("/", { target }), open)).toBeNull();
      expect(shortcutFor(press("k", { target }), open)).toBeNull();
    }
    const editable = { ...body, isContentEditable: true };
    expect(shortcutFor(press("j", { target: editable }), open)).toBeNull();
  });

  it("never fires inside an open dialog, menu or listbox", () => {
    const overlayOpen = true;
    for (const key of ["/", " ", "k", "j", "l", "ArrowLeft", "ArrowRight"]) {
      expect(shortcutFor(press(key, { overlayOpen }), open)).toBeNull();
    }
  });

  it("never fires with a modifier held", () => {
    for (const modifier of ["ctrlKey", "metaKey", "altKey"] as const) {
      expect(shortcutFor(press("/", { [modifier]: true }), open)).toBeNull();
      expect(shortcutFor(press("k", { [modifier]: true }), open)).toBeNull();
      expect(
        shortcutFor(press("ArrowLeft", { [modifier]: true }), open),
      ).toBeNull();
    }
    expect(shortcutFor(press("K", { shiftKey: true }), open)).toBeNull();
  });

  it("lets Space keep its meaning on a button or link", () => {
    for (const tagName of ["BUTTON", "A"]) {
      const target = { ...body, tagName };
      expect(shortcutFor(press(" ", { target }), open)).toBeNull();
    }
    const link = { ...body, tagName: "A" };
    expect(shortcutFor(press("k", { target: link }), open)).toBe("toggle");
  });

  it("ignores a held Space and handled events", () => {
    expect(shortcutFor(press(" ", { repeat: true }), open)).toBeNull();
    expect(
      shortcutFor(press("/", { defaultPrevented: true }), open),
    ).toBeNull();
  });
});
