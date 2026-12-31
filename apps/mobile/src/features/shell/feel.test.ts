import { beforeEach, expect, test, vi } from "vitest";
import { feel } from "./feel.ts";

const motor = vi.hoisted(() => ({ calls: [] as string[], missing: false }));

vi.mock("expo-haptics", () => {
  // No `vi.fn`, which would handle a rejection itself and so hide it.
  const vibrate = async (call: string) => {
    motor.calls.push(call);
    if (motor.missing) throw new Error("no vibrator");
  };
  return {
    impactAsync: (style: string) => vibrate(`impact ${style}`),
    notificationAsync: (type: string) => vibrate(`notification ${type}`),
    selectionAsync: () => vibrate("selection"),
    ImpactFeedbackStyle: { Light: "light" },
    NotificationFeedbackType: { Success: "success", Error: "error" },
  };
});

beforeEach(() => {
  motor.calls = [];
  motor.missing = false;
});

test.each([
  ["press", "impact light"],
  ["done", "notification success"],
  ["failed", "notification error"],
  ["tick", "selection"],
] as const)("%s is felt as %s", (what, call) => {
  feel(what);
  expect(motor.calls).toEqual([call]);
});

test("a phone without a motor does not mind", async () => {
  motor.missing = true;
  const unhandled = vi.fn();
  process.on("unhandledRejection", unhandled);
  feel("press");
  await new Promise((resolve) => setImmediate(resolve));
  process.off("unhandledRejection", unhandled);
  expect(motor.calls).toHaveLength(1);
  expect(unhandled).not.toHaveBeenCalled();
});
