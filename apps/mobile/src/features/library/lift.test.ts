import { expect, test } from "vitest";
import { lettingGo, scrolledTo, stillStands, targetAt } from "./lift.ts";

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

test("letting go asks without a move, and drops only by the held finger", () => {
  const held = { id: 1, moving: false, from: "a", target: null };
  const moved = { ...held, moving: true, target: "b" };
  expect(lettingGo(held, [1], "touch")).toBe("ask");
  expect(lettingGo(held, [2], "touch")).toBeNull();
  expect(lettingGo(moved, [1], "responder")).toBe("drop");
  expect(lettingGo(moved, [2], "responder")).toBeNull();
  // The spine's own events stop once its row is gone: they decide nothing then.
  expect(lettingGo(moved, [1], "touch")).toBeNull();
  expect(lettingGo({ ...moved, target: "a" }, [1], "responder")).toBe("back");
  expect(lettingGo({ ...moved, target: null }, [1], "responder")).toBe("back");
});
