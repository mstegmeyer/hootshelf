import { afterEach, beforeEach, expect, it, vi } from "vitest";

const page = new EventTarget();
let whileHere: typeof import("./page-left").whileHere;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("window", page);
  vi.resetModules();
  ({ whileHere } = await import("./page-left"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const leave = () => page.dispatchEvent(new Event("pagehide"));
const comeBack = () =>
  page.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
const never = new Promise<never>(() => {});
const failed = () => Promise.reject(new Error("offline"));

it("waits for what is under way", async () => {
  await expect(whileHere(Promise.resolve("saved"))).resolves.toBe("saved");
});

it("stops waiting when the page is left, also for what follows", async () => {
  const wait = whileHere(never);
  leave();
  await expect(wait).resolves.toBeUndefined();
  await expect(whileHere(never)).resolves.toBeUndefined();
});

it("waits again once the page is back", async () => {
  leave();
  comeBack();
  const ended = vi.fn();
  void whileHere(never).then(ended);
  await vi.advanceTimersByTimeAsync(1000);
  expect(ended).not.toHaveBeenCalled();
});

it("takes a failure just before the page is left for its end", async () => {
  const wait = whileHere(failed());
  await vi.advanceTimersByTimeAsync(5);
  leave();
  await expect(wait).resolves.toBeUndefined();
});

it("passes any other failure on", async () => {
  const wait = expect(whileHere(failed())).rejects.toThrow("offline");
  await vi.advanceTimersByTimeAsync(100);
  await wait;
});
