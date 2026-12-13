import { describe, expect, test } from "vitest";
import { jumped, type Moves, moved, reflowed, startMoves } from "./moves.ts";

const opened = (place = "p1") => moved(startMoves<string>(), place, 0).moves;

test("saves nothing for the place it opened at", () => {
  expect(moved(startMoves<string>(), "p1", 0)).toEqual({
    moves: { last: "p1", backTo: null, pending: null, reflowUntil: 0 },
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
    moves: { last: "p9", backTo: "p1", pending: null, reflowUntil: 0 },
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
    moves: { last: "p1", backTo: null, pending: null, reflowUntil: 0 },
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

test("every event inside a reflow window is not a turn and keeps the way back", () => {
  const away = moved(jumped(opened(), true, 50), "p9", 60).moves;
  const m = reflowed(away, 100);
  const first = moved(m, "p9b", 200);
  const second = moved(first.moves, "p9c", 900);
  for (const result of [first, second]) {
    expect([result.save, result.turned, result.moves.backTo]).toEqual([
      true,
      false,
      "p1",
    ]);
  }
  const after = moved(second.moves, "p10", 1101);
  expect([after.turned, after.moves.backTo]).toEqual([true, null]);
});

test("a jump announced during a reflow window still arrives as a jump with its way back", () => {
  const m = jumped(reflowed(opened(), 100), true, 150);
  const arrival = moved(m, "p9", 200);
  expect([arrival.turned, arrival.moves.backTo]).toEqual([false, "p1"]);
});

describe("a move farther than three screens", () => {
  test("one screen forward or back is a turn, and so is a chapter boundary", () => {
    expect(moved(opened(), "p2", 10, 0.01, 0.01).turned).toBe(true);
    expect(moved(opened(), "p0", 10, 0.01, 0.01).turned).toBe(true);
    expect(moved(opened(), "p2", 10, 0.01, 0.01).moves.backTo).toBeNull();
    expect(moved(opened(), "p2", 10, 0.03, 0.01).turned).toBe(true);
  });

  test("is a jump with the earlier place as the way back", () => {
    const far = moved(opened(), "p9", 10, 0.5, 0.01);
    expect(far).toEqual({
      moves: { last: "p9", backTo: "p1", pending: null, reflowUntil: 0 },
      save: true,
      turned: false,
    });
  });

  test("a second far move keeps the first way back", () => {
    const first = moved(opened(), "p9", 10, 0.5, 0.01);
    expect(moved(first.moves, "p20", 20, 0.4, 0.01).moves.backTo).toBe("p1");
  });

  test("without a known span it is a turn as before", () => {
    expect(moved(opened(), "p9", 10, 0.5, null).turned).toBe(true);
    expect(moved(opened(), "p9", 10, 0.5, 0).turned).toBe(true);
  });

  test("a pending jump or a reflow decides first", () => {
    const reflow = moved(reflowed(opened(), 5), "p9", 10, 0.5, 0.01);
    expect([reflow.turned, reflow.moves.backTo]).toEqual([false, null]);
    const back = moved(jumped(opened(), false, 5), "p9", 10, 0.5, 0.01);
    expect(back.moves.backTo).toBeNull();
  });
});
