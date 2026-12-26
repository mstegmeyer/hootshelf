import type { StampedSettings } from "@hootshelf/core";
import { describe, expect, it, vi } from "vitest";
import { createPlayerSettings, settingsKey } from "./player-settings";

function setup(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
  const send = vi.fn<(changes: StampedSettings) => void>();
  const settings = createPlayerSettings({ storage, now: () => 1000, send });
  return { data, settings, send };
}

describe("the browser's player settings", () => {
  it("are the defaults until something is known", () => {
    const { settings } = setup();
    expect(settings.get()).toMatchObject({ rate: 1, skipBack: 15 });
    expect(settings.get()).toBe(settings.get());
  });

  it("keep a change and send it in the server's time", () => {
    const { settings, send } = setup();
    const listener = vi.fn();
    settings.receive({ settings: {}, offset: 500 });
    settings.subscribe(listener);

    settings.change({ skipBack: 10 });

    expect(settings.get().skipBack).toBe(10);
    expect(listener).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledWith({
      skipBack: { value: 10, changedAt: 1500 },
    });
  });

  it("take what another device changed later", () => {
    const { settings, send } = setup();
    settings.change({ skipBack: 10, rate: 1.5 });
    send.mockClear();

    settings.sync({
      settings: {
        skipBack: { value: 45, changedAt: 2000 },
        rate: { value: 1.5, changedAt: 900 },
      },
      offset: 0,
    });

    expect(settings.get()).toMatchObject({ skipBack: 45, rate: 1.5 });
    expect(send).not.toHaveBeenCalled();
  });

  it("send again what the server does not have, such as a change made offline", () => {
    const { settings, send } = setup();
    settings.change({ skipForward: 60, rewind: false });
    send.mockClear();

    settings.sync({
      settings: { skipForward: { value: 45, changedAt: 500 } },
      offset: 0,
    });

    expect(settings.get().skipForward).toBe(60);
    expect(send).toHaveBeenCalledWith({
      skipForward: { value: 60, changedAt: 1000 },
      rewind: { value: false, changedAt: 1000 },
    });
  });

  it("hand in the speed this browser kept, if the person has none", () => {
    const { data, settings, send } = setup({ "player.rate": "1.75" });
    expect(settings.get().rate).toBe(1.75);

    settings.sync({ settings: {}, offset: 0 });

    expect(send).toHaveBeenCalledWith({
      rate: { value: 1.75, changedAt: 0 },
    });
    expect(data.has("player.rate")).toBe(false);
    expect(settings.get().rate).toBe(1.75);
  });

  it("drop the browser's speed for the person's", () => {
    const { data, settings, send } = setup({ "player.rate": "1.75" });

    settings.sync({
      settings: { rate: { value: 1.25, changedAt: 5 } },
      offset: 0,
    });

    expect(settings.get().rate).toBe(1.25);
    expect(send).not.toHaveBeenCalled();
    expect(data.has("player.rate")).toBe(false);
  });

  it("do not hand in the normal speed", () => {
    const { settings, send } = setup({ "player.rate": "1" });
    settings.sync({ settings: {}, offset: 0 });
    expect(send).not.toHaveBeenCalled();
  });

  it("survive a broken entry", () => {
    const { settings } = setup({ [settingsKey]: "nonsense" });
    expect(settings.get().rewind).toBe(true);
  });
});
