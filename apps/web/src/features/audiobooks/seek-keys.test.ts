import { describe, expect, it } from "vitest";
import { seekKeyTarget } from "./seek-keys";

const chapter = { start: 600_000, end: 1_800_000 };

describe("seekKeyTarget", () => {
  it("moves ten seconds with the arrow keys", () => {
    expect(seekKeyTarget("ArrowRight", 900_000, chapter)).toBe(910_000);
    expect(seekKeyTarget("ArrowUp", 900_000, chapter)).toBe(910_000);
    expect(seekKeyTarget("ArrowLeft", 900_000, chapter)).toBe(890_000);
    expect(seekKeyTarget("ArrowDown", 900_000, chapter)).toBe(890_000);
  });

  it("moves a minute with PageUp and PageDown", () => {
    expect(seekKeyTarget("PageUp", 900_000, chapter)).toBe(960_000);
    expect(seekKeyTarget("PageDown", 900_000, chapter)).toBe(840_000);
  });

  it("goes to the start and the end of the range with Home and End", () => {
    expect(seekKeyTarget("Home", 900_000, chapter)).toBe(600_000);
    expect(seekKeyTarget("End", 900_000, chapter)).toBe(1_800_000);
  });

  it("stops at the start of the range", () => {
    expect(seekKeyTarget("ArrowLeft", 605_000, chapter)).toBe(600_000);
    expect(seekKeyTarget("PageDown", 630_000, chapter)).toBe(600_000);
  });

  it("stops at the end of the range", () => {
    expect(seekKeyTarget("ArrowRight", 1_795_000, chapter)).toBe(1_800_000);
    expect(seekKeyTarget("PageUp", 1_770_000, chapter)).toBe(1_800_000);
  });

  it("leaves the other keys to the slider", () => {
    expect(seekKeyTarget("Tab", 900_000, chapter)).toBeNull();
    expect(seekKeyTarget("a", 900_000, chapter)).toBeNull();
  });
});
