import { describe, expect, it } from "vitest";
import { besideAt, besideInGrid, isDrag, scrollStep } from "./drag";

const boxes = [
  { key: "a", start: 0, end: 100 },
  { key: "b", start: 110, end: 210 },
  { key: "c", start: 220, end: 320 },
];

describe("besideAt", () => {
  it("places before or after the neighbour the pointer passed", () => {
    expect(besideAt(boxes, 20, "c")).toEqual({ before: "a" });
    expect(besideAt(boxes, 190, "a")).toEqual({ after: "b" });
    expect(besideAt(boxes, 900, "a")).toEqual({ after: "c" });
  });

  it("is null where the thing would stay", () => {
    expect(besideAt(boxes, 105, "a")).toBeNull();
    expect(besideAt(boxes, 170, "b")).toBeNull();
    expect(besideAt([], 10, "a")).toBeNull();
  });

  it("places something that comes from elsewhere", () => {
    expect(besideAt(boxes, 900, "x")).toEqual({ after: "c" });
  });
});

describe("besideInGrid", () => {
  const rect = (key: string, left: number, top: number) => ({
    key,
    left,
    right: left + 100,
    top,
    bottom: top + 50,
  });
  // a b / c d
  const two = [
    rect("a", 0, 0),
    rect("b", 100, 0),
    rect("c", 0, 50),
    rect("d", 100, 50),
  ];

  it("reads a grid line by line", () => {
    expect(besideInGrid(two, { x: 20, y: 70 }, "a")).toEqual({ after: "b" });
    expect(besideInGrid(two, { x: 190, y: 20 }, "d")).toEqual({ after: "b" });
    expect(besideInGrid(two, { x: 10, y: 10 }, "d")).toEqual({ before: "a" });
  });

  it("goes by the height in a single column", () => {
    const one = [rect("a", 0, 0), rect("b", 0, 50), rect("c", 0, 100)];
    expect(besideInGrid(one, { x: 90, y: 110 }, "a")).toEqual({ after: "b" });
    expect(besideInGrid(one, { x: 5, y: 140 }, "a")).toEqual({ after: "c" });
  });

  it("stays where it was", () => {
    expect(besideInGrid(two, { x: 20, y: 20 }, "a")).toBeNull();
  });
});

describe("isDrag", () => {
  it("starts after 7 px in any direction", () => {
    expect(isDrag(4, 4)).toBe(false);
    expect(isDrag(0, 7)).toBe(true);
    expect(isDrag(-5, -5)).toBe(true);
  });
});

describe("scrollStep", () => {
  it("scrolls only within 60 px of an edge, faster the nearer", () => {
    expect(scrollStep(500, 0, 1000)).toBe(0);
    expect(scrollStep(30, 0, 1000)).toBeLessThan(0);
    expect(scrollStep(990, 0, 1000)).toBeGreaterThan(scrollStep(950, 0, 1000));
  });
});
