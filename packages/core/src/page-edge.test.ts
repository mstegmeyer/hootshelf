import { describe, expect, it } from "vitest";
import { dragged, stepped } from "./page-edge.ts";

const book = { total: 300 };
const audiobook = { total: 600_000, grain: 60_000 };

describe("dragged", () => {
  it("moves by the share of the bar", () => {
    expect(dragged(100, 0.1, book)).toBe(130);
    expect(dragged(100, -0.1, book)).toBe(70);
  });

  it("stays between the start and the last place before the end", () => {
    expect(dragged(100, -1, book)).toBe(0);
    expect(dragged(290, 0.5, book)).toBe(299);
    expect(dragged(90_000, 1, audiobook)).toBe(540_000);
  });

  it("stops at whole steps", () => {
    expect(dragged(100, 0.0051, book)).toBe(102);
    expect(dragged(90_000, 0.1, audiobook)).toBe(180_000);
  });

  it("stops one step before the end of a length that is no whole number of steps", () => {
    const odd = { total: 630_000, grain: 60_000 };
    expect(dragged(90_000, 0.5, odd)).toBe(420_000);
    expect(dragged(90_000, 1, odd)).toBe(570_000);
  });

  it("keeps a place between two steps that was not moved", () => {
    expect(dragged(90_000, 0, audiobook)).toBe(90_000);
  });

  it("never goes against the finger", () => {
    expect(dragged(80_000, 0.001, audiobook)).toBe(80_000);
    expect(dragged(100_000, -0.001, audiobook)).toBe(100_000);
    expect(dragged(590_000, 0.1, audiobook)).toBe(590_000);
  });

  it("has only the start in a book shorter than one step", () => {
    expect(dragged(0, 1, { total: 30_000, grain: 60_000 })).toBe(0);
  });
});

describe("stepped", () => {
  it("moves one step with the arrows", () => {
    expect(stepped(10, "ArrowRight", book)).toBe(11);
    expect(stepped(10, "ArrowUp", book)).toBe(11);
    expect(stepped(10, "ArrowLeft", book)).toBe(9);
    expect(stepped(10, "ArrowDown", book)).toBe(9);
    expect(stepped(90_000, "ArrowRight", audiobook)).toBe(150_000);
  });

  it("moves ten steps with Page Up and Page Down", () => {
    expect(stepped(10, "PageUp", book)).toBe(20);
    expect(stepped(10, "PageDown", book)).toBe(0);
    expect(stepped(25, "PageDown", book)).toBe(15);
  });

  it("goes to the start and to the last place before the end", () => {
    expect(stepped(10, "Home", book)).toBe(0);
    expect(stepped(10, "End", book)).toBe(299);
    expect(stepped(90_000, "End", audiobook)).toBe(540_000);
  });

  it("neither leaves the book nor finishes it", () => {
    expect(stepped(0, "ArrowLeft", book)).toBe(0);
    expect(stepped(299, "ArrowRight", book)).toBe(299);
    expect(stepped(295, "PageUp", book)).toBe(299);
  });

  it("does not lead back from a place in the last step", () => {
    expect(stepped(590_000, "ArrowRight", audiobook)).toBe(590_000);
    expect(stepped(590_000, "End", audiobook)).toBe(590_000);
    expect(stepped(590_000, "ArrowLeft", audiobook)).toBe(530_000);
  });

  it("leaves other keys alone", () => {
    expect(stepped(10, "a", book)).toBeNull();
    expect(stepped(10, "Enter", book)).toBeNull();
  });
});
