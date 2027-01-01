import { describe, expect, test } from "vitest";
import {
  besideOf,
  type Drag,
  dropBeside,
  dropIndex,
  edgeSpeed,
  edgeStep,
  heldAt,
  intoView,
  type Move,
  moved,
  orderHeld,
  rowsInView,
  targetOf,
} from "./reorder.ts";

describe("moving a row", () => {
  test("puts it at its new place and keeps the others in order", () => {
    expect(moved(["a", "b", "c", "d"], 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(moved(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moved(["a", "b"], 0, 0)).toEqual(["a", "b"]);
  });

  test("names the row it passed last, which is on the list for certain", () => {
    expect(besideOf(["a", "b", "c"], 2, 0)).toEqual({ before: "a" });
    expect(besideOf(["a", "b", "c"], 0, 1)).toEqual({ after: "b" });
    expect(besideOf(["a", "b", "c"], 1, 1)).toBeNull();
  });
});

describe("a move from the menu", () => {
  const choose = (ids: string[], id: string, move: Move) => {
    const from = ids.indexOf(id);
    const to = targetOf(move, from, ids.length);
    return to === null ? null : moved(ids, from, to);
  };

  test("leads one place up, one place down or to the top", () => {
    const ids = ["a", "b", "c", "d"];
    expect(choose(ids, "c", "earlier")).toEqual(["a", "c", "b", "d"]);
    expect(choose(ids, "c", "later")).toEqual(["a", "b", "d", "c"]);
    expect(choose(ids, "c", "toTop")).toEqual(["c", "a", "b", "d"]);
  });

  test("goes from where the row is by then, not from where the menu opened", () => {
    // It was the last one until then.
    const pulled = ["e", "a", "b", "c", "d"];
    expect(choose(pulled, "e", "earlier")).toBeNull();
    expect(choose(pulled, "e", "toTop")).toBeNull();
    expect(choose(pulled, "e", "later")).toEqual(["a", "e", "b", "c", "d"]);
  });

  test("leads nowhere at the end of the list and for a row that has gone", () => {
    expect(choose(["a", "b"], "b", "later")).toBeNull();
    for (const move of ["earlier", "later", "toTop"] as const) {
      expect(choose(["a"], "a", move)).toBeNull();
      expect(choose(["a", "b"], "gone", move)).toBeNull();
    }
  });
});

describe("where a dragged row is dropped", () => {
  test.each([
    { name: "two and a half rows up", dy: -190, at: 0 },
    { name: "less than half a row", dy: 37, at: 2 },
    { name: "just over half a row", dy: 39, at: 3 },
    { name: "past the end", dy: 9000, at: 4 },
    { name: "above the top", dy: -9000, at: 0 },
  ])("$name", ({ dy, at }) => {
    expect(dropIndex(2, dy, 76, 5)).toBe(at);
  });
});

describe("the speed near an edge", () => {
  test("is none in the middle, up at the top and down at the bottom", () => {
    expect(edgeSpeed(300, 600)).toBe(0);
    expect(edgeSpeed(60, 600)).toBe(0);
    expect(edgeSpeed(540, 600)).toBe(0);
    expect(edgeSpeed(10, 600)).toBeLessThan(0);
    expect(edgeSpeed(595, 600)).toBeGreaterThan(0);
  });

  test("grows towards the edge and no further beyond it", () => {
    expect(edgeSpeed(10, 600)).toBeLessThan(edgeSpeed(40, 600));
    expect(edgeSpeed(-80, 600)).toBe(edgeSpeed(0, 600));
    expect(edgeSpeed(900, 600)).toBe(edgeSpeed(600, 600));
  });
});

const rows = (count: number) => Array.from({ length: count }, (_, i) => `${i}`);

/** The third of ten rows of 76 points, in a list that begins 230 down the page. */
const drag: Drag = {
  ids: rows(10),
  from: 2,
  start: 400,
  dy: 0,
  listTop: 230,
  scrolled: 0,
};

describe("the held row", () => {
  test("is under the finger, and over the place nearest to it", () => {
    expect(heldAt({ ...drag, dy: 40 }, rows(10), 76)).toEqual({
      top: 422,
      at: 3,
    });
  });

  test("stands still under a finger that rests while the page goes along", () => {
    for (const scrolled of [0, 15, 30, 300]) {
      expect(
        heldAt({ ...drag, dy: 40, scrolled }, rows(10), 76).top,
      ).toBeCloseTo(422, 9);
    }
    expect(heldAt({ ...drag, dy: 40, scrolled: 300 }, rows(10), 76).at).toBe(6);
  });

  test("stays within the list, also in one that has become shorter", () => {
    expect(heldAt({ ...drag, dy: -900 }, rows(10), 76)).toEqual({
      top: 230,
      at: 0,
    });
    expect(heldAt({ ...drag, dy: 900 }, rows(10), 76)).toEqual({
      top: 914,
      at: 9,
    });
    expect(heldAt({ ...drag, dy: 900, scrolled: 300 }, rows(10), 76)).toEqual({
      top: 614,
      at: 9,
    });
    expect(heldAt({ ...drag, dy: 900 }, rows(4), 76)).toEqual({
      top: 458,
      at: 3,
    });
  });
});

describe("how far the page goes along with a drag", () => {
  const page = { top: 100, bottom: 700 };
  const step = (now: Partial<Drag>) =>
    edgeStep({ ...drag, ...now }, page, 76, 20);

  test("is nothing away from the edges", () => {
    expect(step({ dy: 100 })).toBe(0);
  });

  test("is as long as the time that has passed", () => {
    expect(step({ dy: 300 })).toBe(18);
    expect(edgeStep({ ...drag, dy: 300 }, page, 76, 10)).toBe(9);
    expect(step({ dy: -300, scrolled: 200 })).toBe(-18);
  });

  test("ends with the list's last row at the bottom and its first at the top", () => {
    expect(step({ dy: 300, scrolled: 285 })).toBe(5);
    expect(step({ dy: 300, scrolled: 290 })).toBe(0);
    expect(step({ dy: -300, scrolled: 135 })).toBe(-5);
    expect(step({ dy: -300 })).toBe(0);
  });

  test("is nothing for a row taken up beside an edge until the finger goes there", () => {
    const beside = { start: 690, listTop: 520 };
    expect(step({ ...beside })).toBe(0);
    expect(step({ ...beside, dy: 5 })).toBe(0);
    expect(step({ ...beside, dy: -20 })).toBe(0);
    expect(step({ ...beside, dy: 9 })).toBeGreaterThan(0);
  });
});

describe("how far the page scrolls to a row moved without dragging", () => {
  const page = { top: 100, bottom: 700 };

  test("is nothing for one that is visible", () => {
    expect(intoView({ top: 100, bottom: 176 }, page)).toBe(0);
    expect(intoView({ top: 624, bottom: 700 }, page)).toBe(0);
  });

  test("is just enough to show all of one that is not", () => {
    expect(intoView({ top: -300, bottom: -224 }, page)).toBe(-400);
    expect(intoView({ top: 650, bottom: 726 }, page)).toBe(26);
  });
});

describe("the order on screen while a row is held", () => {
  const held = { ids: ["a", "b", "c", "d"], id: "d", at: 1 };

  test("has the held row where the finger is", () => {
    expect(orderHeld(held, ["a", "b", "c", "d"])).toEqual(["a", "d", "b", "c"]);
  });

  test("waits with an order that arrives meanwhile, and with a new row", () => {
    expect(orderHeld(held, ["e", "d", "c", "b", "a"])).toEqual([
      "a",
      "d",
      "b",
      "c",
    ]);
  });

  test("loses a row that has gone, while the held one stays under the finger", () => {
    expect(orderHeld(held, ["b", "c", "d"])).toEqual(["b", "d", "c"]);
    expect(orderHeld(held, ["a", "b", "d"])).toEqual(["a", "d", "b"]);
    expect(orderHeld({ ...held, at: 2 }, ["a", "d"])).toEqual(["a", "d"]);
  });

  test("is over once the held row itself has gone", () => {
    expect(orderHeld(held, ["a", "b", "c"])).toBeNull();
  });
});

describe("the drop", () => {
  const held = { ids: ["a", "b", "c", "d"], id: "d", at: 1 };

  test("names the row that made room", () => {
    expect(dropBeside(held, ["a", "b", "c", "d"])).toEqual({ before: "b" });
    expect(dropBeside({ ...held, id: "a", at: 2 }, held.ids)).toEqual({
      after: "c",
    });
  });

  test("names one that is still there, whatever has gone or come meanwhile", () => {
    expect(dropBeside(held, ["a", "c", "d"])).toEqual({ before: "c" });
    expect(dropBeside({ ...held, at: 0 }, ["e", "b", "d"])).toEqual({
      before: "b",
    });
    expect(dropBeside({ ...held, id: "a", at: 3 }, ["a", "b", "d"])).toEqual({
      after: "d",
    });
  });

  test("moves nothing back at the same place, or once the row has gone", () => {
    expect(dropBeside({ ...held, at: 3 }, held.ids)).toBeNull();
    expect(dropBeside({ ...held, at: 1 }, ["a", "d"])).toBeNull();
    expect(dropBeside(held, ["a", "b", "c"])).toBeNull();
  });
});

describe("the rows that are drawn", () => {
  const list = { rowHeight: 100, count: 300 };

  test("cover the screen and half a screen more on each side", () => {
    const { first, last } = rowsInView({
      ...list,
      top: -5000,
      height: 800,
    });
    expect(first).toBeLessThanOrEqual(46);
    expect(last).toBeGreaterThanOrEqual(62);
    expect(last - first).toBeLessThan(24);
  });

  test("are the first ones where the list begins below the screen", () => {
    expect(rowsInView({ ...list, top: 300, height: 800 }).first).toBe(0);
    expect(rowsInView({ ...list, top: 9000, height: 800 }).first).toBe(0);
  });

  test("never run past the last one", () => {
    const { first, last } = rowsInView({ ...list, top: -29_500, height: 800 });
    expect(last).toBe(299);
    expect(first).toBeLessThan(290);
  });

  test("stay the same for a little scrolling", () => {
    const at = (top: number) => rowsInView({ ...list, top, height: 800 });
    expect(at(-5001)).toEqual(at(-5090));
  });
});
