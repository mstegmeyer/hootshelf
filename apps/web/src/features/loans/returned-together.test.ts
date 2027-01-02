import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { offerTogether } from "./returned-together";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.runAllTimers();
  vi.useRealTimers();
});

const returned = (title: string) => ({
  title,
  isLent: true,
  undo: vi.fn(async () => {}),
});
const titles = ({ all }: ReturnType<typeof offerTogether>) =>
  all.map(({ title }) => title);

it("takes back every return that is still on offer", async () => {
  const [dune, momo] = [returned("Dune"), returned("Momo")];
  expect(titles(offerTogether(dune))).toEqual(["Dune"]);
  vi.advanceTimersByTime(5000);
  const both = offerTogether(momo);
  expect(titles(both)).toEqual(["Dune", "Momo"]);
  await both.undo();
  expect(dune.undo).toHaveBeenCalledOnce();
  expect(momo.undo).toHaveBeenCalledOnce();
});

it("starts over once the offer is used or has run out", async () => {
  await offerTogether(returned("Dune")).undo();
  expect(titles(offerTogether(returned("Momo")))).toEqual(["Momo"]);
  vi.advanceTimersByTime(6000);
  expect(titles(offerTogether(returned("Stoner")))).toEqual(["Stoner"]);
});
