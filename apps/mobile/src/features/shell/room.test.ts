import { contrast, coverTones } from "@hootshelf/core";
import { describe, expect, it } from "vitest";
import { playerColors, roomOf } from "./room.ts";

const cover = "/api/v1/books/1/cover?size=thumb&v=a.jpg";
const pine = "#0f3529";

describe("the room's colour", () => {
  it("is the deep tone of the cover", () => {
    expect(roomOf(`${cover}&c=d4321f`)).toBe(coverTones("#d4321f").deep);
  });

  it.each([
    ["an older server sends no tone", cover],
    ["the cover is black and white", `${cover}&c=`],
    ["there is no cover", null],
    ["the book is not known yet", undefined],
  ])("is pine when %s", (_, address) => {
    expect(roomOf(address)).toBe(pine);
  });

  it.each(["ffffff", "000000", "f7e600", "00ffff", "8dbb55", "d4321f"])(
    "carries white text over the tone %s",
    (tone) => {
      expect(
        contrast("#ffffff", roomOf(`${cover}&c=${tone}`)),
      ).toBeGreaterThanOrEqual(7);
    },
  );

  it("carries white text without a cover", () => {
    expect(contrast("#ffffff", roomOf(null))).toBeGreaterThanOrEqual(7);
  });

  it("keeps white readable on the pills and the glass button", () => {
    // 16 % white over the room, as the head's pills are filled.
    const lifted = (hex: string) =>
      `#${[1, 3, 5]
        .map((at) => Number.parseInt(hex.slice(at, at + 2), 16))
        .map((value) => Math.round(value + (255 - value) * 0.16))
        .map((value) => value.toString(16).padStart(2, "0"))
        .join("")}`;
    const tones = [0, 64, 128, 192, 255].flatMap((r) =>
      [0, 64, 128, 192, 255].flatMap((g) =>
        [0, 64, 128, 192, 255].map((b) =>
          [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join(""),
        ),
      ),
    );
    for (const address of [
      null,
      ...tones.map((tone) => `${cover}&c=${tone}`),
    ]) {
      const pill = lifted(roomOf(address));
      expect(contrast("#ffffff", pill)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("the player's colours", () => {
  it.each(["ffffff", "000000", "f7e600", "00ffff", "8dbb55", "d4321f", null])(
    "can be read on the room of the tone %s",
    (tone) => {
      const colors = playerColors(roomOf(tone && `${cover}&c=${tone}`));
      const grounds = [colors.surface, colors.accentTint, colors.segmentTrack];
      for (const ground of grounds) {
        for (const text of [colors.ink, colors.inkNav, colors.inkMuted]) {
          expect(contrast(text, ground)).toBeGreaterThanOrEqual(4.5);
        }
      }
      for (const fill of [colors.accent, colors.accentHover]) {
        expect(contrast(colors.onAccent, fill)).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it("are one object for one room, so that styles are built once", () => {
    expect(playerColors("#0f3529")).toBe(playerColors("#0f3529"));
  });
});
