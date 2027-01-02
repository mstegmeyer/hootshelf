import { expect, test } from "vitest";
import {
  glideAt,
  type Heard,
  heldAfter,
  scrolledTo,
  settleAt,
  stillStands,
  targetAt,
} from "./lift.ts";

const shelves = [
  { locationId: "a", top: 0, height: 240 },
  { locationId: "b", top: 300, height: 240 },
];
const list = { left: 0, width: 400 };

test("a spine goes to the shelf under the finger, and to none between two", () => {
  expect(targetAt({ x: 10, y: 100 }, shelves, list)).toBe("a");
  expect(targetAt({ x: 10, y: 270 }, shelves, list)).toBeNull();
  expect(targetAt({ x: 10, y: 539 }, shelves, list)).toBe("b");
});

test("a spine let go beside the list goes to no shelf", () => {
  expect(targetAt({ x: 400, y: 100 }, shelves, list)).toBeNull();
  expect(targetAt({ x: 99, y: 100 }, shelves, { left: 100, width: 9 })).toBe(
    null,
  );
});

test("the page goes along up to where it rests and down to its end", () => {
  const ends = { rest: -140, most: 500 };
  expect(scrolledTo(-140, -10, ends)).toBe(-140);
  expect(scrolledTo(-140, 10, ends)).toBe(-130);
  expect(scrolledTo(-130, -30, ends)).toBe(-140);
  expect(scrolledTo(495, 10, ends)).toBe(500);
  // A page too short to scroll, and one beyond an end, do not jump.
  expect(scrolledTo(-140, 10, { rest: -140, most: -300 })).toBe(-140);
  expect(scrolledTo(520, 10, ends)).toBe(520);
  expect(scrolledTo(-160, -10, ends)).toBe(-160);
});

test("a held copy stands until it leaves its shelf", () => {
  const rooms = [
    { shelves: [{ locationId: "a", copies: [{ copyId: "dune" }] }] },
  ];
  const held = (copyId: string, from: string) => ({ copy: { copyId }, from });
  expect(stillStands(rooms, held("dune", "a"))).toBe(true);
  expect(stillStands(rooms, held("dune", "b"))).toBe(false);
  expect(stillStands(rooms, held("momo", "a"))).toBe(false);
});

/** An event with the fingers it is about and those still on the glass. */
type Step = [heard: Heard, changed: number[], touches: number[]];

/** How a drag by finger 1, lifted from shelf "a", ends, null while it goes on. */
function ending(
  moved: "unmoved" | "moved",
  over: string | null,
  steps: Step[],
) {
  const held = { id: 1, moving: moved === "moved", letGo: false, from: "a" };
  for (const [heard, changed, touches] of steps) {
    const next = heldAfter({ ...held, target: over }, heard, {
      changed,
      touches,
    });
    if (next === "letGo") held.letGo = true;
    else if (next) return next;
  }
  return null;
}

// In the order in which React Native sends them: the responder's first, then
// those of the touched view, unless that is gone.
const lifted: Step[] = [
  ["responderEnd", [1], []],
  ["responderRelease", [1], []],
  ["touchEnd", [1], []],
];
const cancelled: Step[] = [
  ["responderEnd", [1], []],
  ["responderTerminate", [1], []],
  ["touchCancel", [1], []],
];
const firstOfTwo: Step[] = [
  ["responderEnd", [1], [2]],
  ["touchEnd", [1], [2]],
];

test.each<
  [
    what: string,
    moved: "unmoved" | "moved",
    over: string | null,
    steps: Step[],
    result: "ask" | "drop" | "back" | null,
  ]
>([
  ["let go unmoved", "unmoved", null, [["touchEnd", [1], []]], "ask"],
  ["cancelled unmoved", "unmoved", null, [["touchCancel", [1], []]], "back"],
  ["its row gone unmoved", "unmoved", null, [["rowGone", [], []]], "back"],
  ["let go over another shelf", "moved", "b", lifted, "drop"],
  ["let go over its own shelf", "moved", "a", lifted, "back"],
  ["let go over no shelf", "moved", null, lifted, "back"],
  ["cancelled over another shelf", "moved", "b", cancelled, "back"],
  [
    "its row gone on the way, then let go",
    "moved",
    "b",
    [["rowGone", [], []], ...lifted.slice(0, 2)],
    "drop",
  ],
  [
    "another finger comes and goes, unmoved",
    "unmoved",
    null,
    [
      ["touchStart", [2], [1, 2]],
      ["touchEnd", [2], [1]],
    ],
    null,
  ],
  [
    "another finger comes and goes on the way",
    "moved",
    "b",
    [
      ["touchStart", [2], [1, 2]],
      ["responderEnd", [2], [1]],
      ["touchEnd", [2], [1]],
    ],
    null,
  ],
  ["let go while another rests", "moved", "b", firstOfTwo, null],
  [
    "let go, then the resting one too",
    "moved",
    "b",
    [...firstOfTwo, ["responderEnd", [2], []], ["responderRelease", [2], []]],
    "drop",
  ],
  [
    "let go, then the resting one cancelled",
    "moved",
    "b",
    [...firstOfTwo, ["responderEnd", [2], []], ["responderTerminate", [2], []]],
    "back",
  ],
  [
    "both let go at once",
    "moved",
    "b",
    [
      ["responderEnd", [1, 2], []],
      ["responderRelease", [1, 2], []],
    ],
    "drop",
  ],
  [
    "an end nobody heard, then a new touch",
    "moved",
    "b",
    [["touchStart", [1], [1]]],
    "back",
  ],
  [
    "an end nobody heard, then two new touches at once",
    "unmoved",
    null,
    [["touchStart", [1, 2], [1, 2]]],
    "back",
  ],
])("a spine in the air, %s", (_what, moved, over, steps, result) => {
  expect(ending(moved, over, steps)).toBe(result);
});

test("a drag leaves no title half folded", () => {
  const bars = { rest: -210, statusBar: 60 };
  expect(settleAt({ began: -210, offset: -180 }, bars)).toBe(-210);
  // Past the status bar, the title has folded for sure.
  expect(settleAt({ began: -210, offset: -60 }, bars)).toBeNull();
  expect(settleAt({ began: -210, offset: 400 }, bars)).toBeNull();
  // A page the drag did not move stays where a finger settled it.
  expect(settleAt({ began: -180, offset: -180 }, bars)).toBeNull();
  // Without a title that folds, the resting place is the top.
  expect(
    settleAt({ began: 40, offset: 0 }, { rest: 0, statusBar: 60 }),
  ).toBeNull();
});

test("a title left over the page beside a side bar is folded by a glide", () => {
  const page = { rest: -70, most: 900 };
  expect(glideAt({ began: -70, offset: 300 }, page)).toEqual({
    from: 300,
    to: 370,
  });
  // At the end there is no room to go on.
  expect(glideAt({ began: -70, offset: 900 }, page)).toEqual({
    from: 830,
    to: 900,
  });
  expect(glideAt({ began: 300, offset: 500 }, page)).toBeNull();
  expect(glideAt({ began: 300, offset: -70 }, page)).toBeNull();
  expect(glideAt({ began: -70, offset: -70 }, page)).toBeNull();
});
