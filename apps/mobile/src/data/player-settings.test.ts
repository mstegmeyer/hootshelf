import { expect, test, vi } from "vitest";
import {
  playerSettings,
  rates,
  savePlayerSettings,
} from "./player-settings.ts";
import { setting } from "./schema.ts";
import { localCopy } from "./test/fixture.ts";
import { subscribe } from "./version.ts";

test("starts at normal speed", () => {
  expect(playerSettings(localCopy())).toEqual({ rate: 1 });
});
test("keeps the chosen speed and tells subscribers", () => {
  const db = localCopy();
  const listener = vi.fn();
  subscribe(listener);
  savePlayerSettings(db, { rate: 1.5 });
  expect(playerSettings(db)).toEqual({ rate: 1.5 });
  expect(listener).toHaveBeenCalled();
});
test("offers the speeds of the web player", () => {
  expect(rates).toEqual([0.75, 1, 1.25, 1.5, 1.75, 2]);
});
test("reads a speed it does not know as 1", () => {
  const db = localCopy();
  const readAfter = (value: string) => {
    db.insert(setting)
      .values({ key: "player", value })
      .onConflictDoUpdate({ target: setting.key, set: { value } })
      .run();
    return playerSettings(db).rate;
  };
  expect([
    readAfter('{"rate":3}'),
    readAfter('{"rate":"fast"}'),
    readAfter("not json"),
    readAfter("null"),
  ]).toEqual([1, 1, 1, 1]);
});
