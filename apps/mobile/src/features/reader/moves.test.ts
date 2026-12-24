import { describe, expect, test } from "vitest";
import {
  farMove,
  jumped,
  keepRange,
  type Moves,
  moved,
  noRanges,
  reflowed,
  startMoves,
  stillJumping,
} from "./moves.ts";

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

const r = (start: number, end: number) => ({ start, end });
const seen = (...ranges: { start: number; end: number }[]) =>
  ranges.reduce(keepRange, noRanges);

describe("a move that does not adjoin the screen it left", () => {
  const divider = r(0.5, 0.52);
  const prose = r(0.52, 0.524);

  test("forward from a divider into prose is a turn, whichever range came first", () => {
    expect(farMove(0.52, seen(divider, prose))).toBe(false);
    expect(farMove(0.52, seen(divider))).toBe(false);
  });

  test("backward into the divider is a turn when both ranges are known", () => {
    expect(farMove(0.5, seen(prose, divider))).toBe(false);
  });

  test("a spread, and ranges overlapping by a line, are turns", () => {
    expect(farMove(0.02, seen(r(0, 0.02), r(0.02, 0.04)))).toBe(false);
    expect(farMove(0.0199, seen(r(0, 0.02), r(0.0199, 0.0399)))).toBe(false);
  });

  test("the turn after a link is a turn though the next screen starts a hair inside the one reached", () => {
    const afterLink = seen(r(0, 0.0159), r(0.8889, 0.9028));
    expect(farMove(0.90275, afterLink)).toBe(false);
  });

  test("a link ten screens on is far, with both ranges or only the screen left", () => {
    expect(farMove(0.5, seen(r(0.1, 0.104), r(0.5, 0.504)))).toBe(true);
    expect(farMove(0.5, seen(r(0.1, 0.104)))).toBe(true);
  });

  test("a forward turn with only the screen left known is a turn", () => {
    expect(farMove(0.104, seen(r(0.1, 0.104)))).toBe(false);
    expect(farMove(0.108, seen(r(0.1, 0.104)))).toBe(false);
  });

  test("unknown ranges and zero spans are turns", () => {
    expect(farMove(0.5, noRanges)).toBe(false);
    expect(farMove(0.5, seen(r(0.1, 0.1)))).toBe(false);
  });

  test("keeps the last two distinct ranges only", () => {
    const kept = seen(r(0, 0.1), r(0.1, 0.2), r(0.1, 0.2), r(0.2, 0.3));
    expect(kept).toEqual({ older: r(0.1, 0.2), newer: r(0.2, 0.3) });
  });

  test("the first turn after a reflow, which forgets the ranges, is a turn", () => {
    const before = seen(r(0.1, 0.104), r(0.104, 0.108));
    expect(farMove(0.3, before)).toBe(true);
    expect(farMove(0.3, noRanges)).toBe(false);
    expect(farMove(0.2, seen(r(0.2, 0.202)))).toBe(false);
  });

  test("a far move is a jump with the earlier place as the way back, not turned", () => {
    const far = moved(opened(), "p9", 10, true);
    expect(far).toEqual({
      moves: { last: "p9", backTo: "p1", pending: null, reflowUntil: 0 },
      save: true,
      turned: false,
    });
  });

  test("chained far moves keep the first way back; the next turn clears it", () => {
    const first = moved(opened(), "p9", 10, true);
    const second = moved(first.moves, "p20", 20, true);
    expect(second.moves.backTo).toBe("p1");
    const turn = moved(second.moves, "p21", 30, false);
    expect([turn.turned, turn.moves.backTo]).toEqual([true, null]);
  });

  test("a pending jump or a reflow decides first", () => {
    const reflow = moved(reflowed(opened(), 5), "p9", 10, true);
    expect([reflow.turned, reflow.moves.backTo]).toEqual([false, null]);
    const back = moved(jumped(opened(), false, 5), "p9", 10, true);
    expect(back.moves.backTo).toBeNull();
  });
});

test("keeps the jump under way while the reader goes there a second time", () => {
  const again = stillJumping(jumped(opened(), true, 100), 2000);
  const arrival = moved(again, "p9", 2900);
  expect([arrival.moves.backTo, arrival.turned]).toEqual(["p1", false]);
  const late = moved(arrival.moves, "p9b", 2950);
  expect([late.moves.backTo, late.turned]).toEqual(["p1", false]);
});

test("an arrival on the page of the way back leaves none", () => {
  const samePage = (a: string, b: string) => a[1] === b[1];
  const stayed = moved(
    jumped(opened(), true, 100),
    "p1b",
    200,
    false,
    samePage,
  );
  expect(stayed.moves.backTo).toBeNull();

  const away = moved(jumped(opened(), true, 100), "p9", 200).moves;
  const home = moved(jumped(away, true, 300), "p1b", 400, false, samePage);
  expect(home.moves.backTo).toBeNull();
});

test("a jump home that arrives after its time leaves no way back either", () => {
  const away = moved(jumped(opened(), true, 100), "p9", 200).moves;
  const late = moved(jumped(away, true, 300), "p1", 5000, true);
  expect(late.moves.backTo).toBeNull();
});
