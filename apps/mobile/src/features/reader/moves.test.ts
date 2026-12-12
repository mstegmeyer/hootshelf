import { expect, test } from "vitest";
import { jumped, moved, startMoves } from "./moves.ts";

test("saves nothing for the place it opened at", () => {
  expect(moved(startMoves<string>(), "p1")).toEqual({
    moves: { last: "p1", backTo: null, jumping: false },
    save: false,
    turned: false,
  });
});

test("saves a page turn", () => {
  const turn = moved(moved(startMoves<string>(), "p1").moves, "p2");
  expect([turn.save, turn.turned]).toEqual([true, true]);
});

test("keeps the way back through a jump's arrival until the next turn", () => {
  const arrival = moved(
    jumped(moved(startMoves<string>(), "p1").moves, true),
    "p9",
  );
  expect(arrival).toEqual({
    moves: { last: "p9", backTo: "p1", jumping: false },
    save: true,
    turned: false,
  });
  const turn = moved(arrival.moves, "p10");
  expect([turn.moves.backTo, turn.turned]).toEqual([null, true]);
});

test("leads back to where reading was after several jumps", () => {
  let m = moved(startMoves<string>(), "p1").moves;
  m = moved(jumped(m, true), "p9").moves;
  m = moved(jumped(m, true), "p20").moves;
  expect(m.backTo).toBe("p1");
});

test("going back leaves no way back", () => {
  const away = moved(
    jumped(moved(startMoves<string>(), "p1").moves, true),
    "p9",
  ).moves;
  expect(moved(jumped(away, false), "p1")).toEqual({
    moves: { last: "p1", backTo: null, jumping: false },
    save: true,
    turned: false,
  });
});
