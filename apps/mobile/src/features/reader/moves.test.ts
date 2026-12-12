import { expect, test } from "vitest";
import { jumped, type Moves, moved, startMoves } from "./moves.ts";

const opened = (place = "p1") => moved(startMoves<string>(), place, 0).moves;

test("saves nothing for the place it opened at", () => {
  expect(moved(startMoves<string>(), "p1", 0)).toEqual({
    moves: { last: "p1", backTo: null, pending: null },
    save: false,
    turned: false,
  });
});

test("saves a page turn", () => {
  const turn = moved(opened(), "p2", 10);
  expect([turn.save, turn.turned]).toEqual([true, true]);
});

test("keeps the way back through a jump's arrival until the next turn", () => {
  const arrival = moved(jumped(opened(), true, 100), "p9", 200);
  expect(arrival).toEqual({
    moves: { last: "p9", backTo: "p1", pending: null },
    save: true,
    turned: false,
  });
  const turn = moved(arrival.moves, "p10", 300);
  expect([turn.moves.backTo, turn.turned]).toEqual([null, true]);
});

test("leads back to where reading was after several jumps", () => {
  let m = opened();
  m = moved(jumped(m, true, 100), "p9", 200).moves;
  m = moved(jumped(m, true, 300), "p20", 400).moves;
  expect(m.backTo).toBe("p1");
});

test("going back leaves no way back", () => {
  const away = moved(jumped(opened(), true, 100), "p9", 200).moves;
  expect(moved(jumped(away, false, 300), "p1", 400)).toEqual({
    moves: { last: "p1", backTo: null, pending: null },
    save: true,
    turned: false,
  });
});

test("a jump that goes nowhere leaves no way back, and the next move after the time ran out is a turn", () => {
  const m: Moves<string> = jumped(opened(), true, 100);
  expect(m.backTo).toBeNull();
  const next = moved(m, "p2", 100 + 1001);
  expect([next.save, next.turned, next.moves.backTo]).toEqual([
    true,
    true,
    null,
  ]);
});

test("an announced jump survives the opening event, and its arrival is not a turn", () => {
  const announced = jumped(startMoves<string>(), false, 100);
  const first = moved(announced, "p5", 150);
  expect([first.save, first.turned, first.moves.pending]).toEqual([
    false,
    false,
    announced.pending,
  ]);
  const arrival = moved(first.moves, "p5b", 200);
  expect([arrival.save, arrival.turned]).toEqual([true, false]);
  expect(arrival.moves.pending).toBeNull();
});
