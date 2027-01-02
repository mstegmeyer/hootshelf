import { afterEach, expect, it, vi } from "vitest";
import { flight } from "./fly";

const rect = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});

const stub = ({ reduced = false, hidden = false } = {}) => {
  vi.stubGlobal("document", { hidden });
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
  vi.stubGlobal("innerWidth", 1000);
  vi.stubGlobal("innerHeight", 800);
};

afterEach(() => vi.unstubAllGlobals());

const from = rect(400, 100, 100, 150);
const to = rect(20, 20, 200, 300);

it("moves and scales the one onto the other", () => {
  stub();
  expect(flight(from, to)).toBe("translate(-380px, -80px) scale(2, 2)");
});

it.each([
  ["with reduced motion", { reduced: true }, from, to],
  ["on a hidden page", { hidden: true }, from, to],
  ["from out of sight", {}, rect(400, 900, 100, 150), to],
  ["to out of sight", {}, from, rect(-300, 20, 200, 300)],
  ["to what has no size", {}, from, rect(0, 0, 0, 0)],
])("does not fly %s", (_, page, start, end) => {
  stub(page);
  expect(flight(start, end)).toBeNull();
});
