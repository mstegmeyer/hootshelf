import { describe, expect, it } from "vitest";
import { testClock } from "../../test/clock.ts";
import { setup } from "../reading/test-setup.ts";

const at = Date.parse("2026-12-20T12:00:00Z");
const path = "/account/player-settings";

describe("player settings", () => {
  it("keeps each setting with the later change, however late it arrives", async () => {
    const { call } = await setup(testClock(at));

    expect((await call(path)).body).toEqual({ settings: {}, serverTime: at });
    await call(path, "PATCH", {
      rate: { value: 1.25, changedAt: at - 10 },
      skipBack: { value: 10, changedAt: at - 30 },
    });
    // Made before the speed above was, and after the skip length.
    await call(path, "PATCH", {
      rate: { value: 1.5, changedAt: at - 20 },
      skipBack: { value: 45, changedAt: at - 20 },
      shake: { value: true, changedAt: 0 },
    });

    expect((await call(path)).body.settings).toEqual({
      rate: { value: 1.25, changedAt: at - 10 },
      skipBack: { value: 45, changedAt: at - 20 },
      shake: { value: true, changedAt: 0 },
    });
  });

  it("takes a time in the future as now", async () => {
    const clock = testClock(at);
    const { call } = await setup(clock);

    const answer = await call(path, "PATCH", {
      rewind: { value: false, changedAt: at + 60_000 },
    });

    expect(answer.body.settings.rewind).toEqual({
      value: false,
      changedAt: at,
    });
  });

  it("ignores settings it does not know and refuses values it does not offer", async () => {
    const { call } = await setup(testClock(at));

    const unknown = await call(path, "PATCH", {
      volume: { value: 3, changedAt: at },
    });
    expect(unknown).toMatchObject({ status: 200, body: { settings: {} } });

    for (const body of [
      { rate: { value: 1.02, changedAt: at } },
      { rate: { value: 2.5, changedAt: at } },
      { skipForward: { value: 20, changedAt: at } },
      { rewind: { value: 1, changedAt: at } },
    ]) {
      expect((await call(path, "PATCH", body)).status).toBe(400);
    }
  });

  it("belongs to one person", async () => {
    const { call, addMember } = await setup(testClock(at));
    await call(path, "PATCH", { skipBack: { value: 60, changedAt: at } });

    const member = await addMember("Ben", "ben@example.com");

    expect((await member.call(path)).body.settings).toEqual({});
  });
});
