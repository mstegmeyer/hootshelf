import { describe, expect, it } from "vitest";
import {
  isPlayerSetting,
  mergePlayerSettings,
  nearestRate,
  playerSettingsOf,
  type StampedSettings,
} from "./player-settings.ts";

describe("player settings", () => {
  it("have defaults for what nobody has set", () => {
    expect(playerSettingsOf({})).toEqual({
      rate: 1,
      skipBack: 15,
      skipForward: 30,
      rewind: true,
      shake: false,
    });
  });

  it("merge each setting by when it was changed", () => {
    const phone: StampedSettings = {
      rate: { value: 1.25, changedAt: 20 },
      skipBack: { value: 10, changedAt: 5 },
    };
    const browser: StampedSettings = {
      rate: { value: 1.5, changedAt: 10 },
      skipBack: { value: 45, changedAt: 30 },
    };
    const merged = {
      rate: { value: 1.25, changedAt: 20 },
      skipBack: { value: 45, changedAt: 30 },
    };
    expect(mergePlayerSettings(phone, browser)).toEqual(merged);
    expect(mergePlayerSettings(browser, phone)).toEqual(merged);
  });

  it("keep what was stored first on a tie", () => {
    const stored = { rewind: { value: false, changedAt: 1 } };
    expect(
      mergePlayerSettings(stored, { rewind: { value: true, changedAt: 1 } }),
    ).toEqual(stored);
  });

  it("leave out unknown settings and values", () => {
    const other = {
      skipBack: { value: 20, changedAt: 1 },
      volume: { value: 1, changedAt: 1 },
    } as StampedSettings;
    expect(mergePlayerSettings({}, other)).toEqual({});
    expect(playerSettingsOf(other).skipBack).toBe(15);
  });

  it("offer speeds from 0.5 to 2 in steps of 0.05", () => {
    expect([0.5, 0.55, 1.15, 2].map((r) => isPlayerSetting("rate", r))).toEqual(
      [true, true, true, true],
    );
    expect([0.45, 1.02, 2.05].map((r) => isPlayerSetting("rate", r))).toEqual([
      false,
      false,
      false,
    ]);
    expect(nearestRate(1.1 + 0.05)).toBe(1.15);
  });
});
