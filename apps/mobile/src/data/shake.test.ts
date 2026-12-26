import { describe, expect, it } from "vitest";
import { type Motion, shakeDetector } from "./shake.ts";

const sampleMs = 40;

type Force = [x: number, y: number, z: number];

/** Readings over `ms` of a phone that feels `force` at each moment, with a sensor's noise. */
function motions(ms: number, force: (at: number) => Force, from = 0): Motion[] {
  return Array.from({ length: Math.floor(ms / sampleMs) }, (_, index) => {
    const at = index * sampleMs;
    const noise = 0.03 * Math.sin(index * 12.9898);
    const [x, y, z] = force(at);
    return { at: from + at, x: x + noise, y: y - noise, z: z + noise };
  });
}

/** How often the detector tells of a shake, given the readings in the phone's batches of five. */
function shakes(readings: Motion[]) {
  const detect = shakeDetector();
  let count = 0;
  for (let index = 0; index < readings.length; index += 5) {
    if (detect(readings.slice(index, index + 5))) count++;
  }
  return count;
}

const swing = (at: number, hertz: number, g: number) =>
  g * Math.sin((2 * Math.PI * hertz * at) / 1000);

/** What is left of a knock at `start`: it rings and dies away within some 150 milliseconds. */
const knock = (at: number, start: number, g: number) =>
  at < start
    ? 0
    : g * Math.exp(-(at - start) / 50) * Math.cos((at - start) / 12);

describe("shakeDetector", () => {
  it.each([
    ["slowly", 2.5, 1.5],
    ["as most people do", 4, 2],
    ["quickly", 6, 2.5],
  ])("hears a phone shaken %s", (_, hertz, g) => {
    const lying = (at: number): Force => [swing(at, hertz, g), 0, 1];
    const upright = (at: number): Force => [0, 1 + swing(at, hertz, g), 0];
    const askew = (at: number): Force => [
      0.6 + swing(at, hertz, g * 0.7),
      0.5 - swing(at, hertz, g * 0.7),
      0.6,
    ];
    for (const force of [lying, upright, askew]) {
      expect(shakes(motions(1600, force))).toBe(1);
    }
  });

  it("takes shaking that goes on for one shake, and hears the next one", () => {
    const shaking = (at: number): Force => [swing(at, 4, 2), 0, 1];
    const still = (): Force => [0, 0, 1];
    expect(shakes(motions(2400, shaking))).toBe(1);
    expect(
      shakes([
        ...motions(1600, shaking),
        ...motions(3000, still, 1600),
        ...motions(1600, shaking, 4600),
      ]),
    ).toBe(2);
  });

  it("leaves a phone alone that lies still", () => {
    expect(shakes(motions(10_000, () => [0, 0, 1]))).toBe(0);
  });

  it("leaves turning over in bed alone, also with the phone in the hand", () => {
    // Half a turn and back, each in 0.6 seconds, with a shove against the mattress.
    const turning = (at: number): Force => {
      const angle = Math.PI * Math.min(1, at / 600, Math.max(0, 3 - at / 600));
      return [
        Math.sin(angle) + knock(at, 600, 0.9),
        knock(at, 1800, 0.9),
        Math.cos(angle),
      ];
    };
    expect(shakes(motions(3000, turning))).toBe(0);
  });

  it("leaves a phone alone that is picked up and put down, also hard", () => {
    const putDown = (at: number): Force => [
      0.3 * Math.sin(at / 300),
      knock(at, 1200, 1.5),
      1 + knock(at, 1200, 4) + knock(at, 1400, 2),
    ];
    expect(shakes(motions(3000, putDown))).toBe(0);
  });

  it("leaves walking with the phone in a pocket alone", () => {
    const walking = (at: number): Force => [
      swing(at, 1, 0.2),
      1 + swing(at, 2, 0.5),
      0.2,
    ];
    expect(shakes(motions(10_000, walking))).toBe(0);
  });
});
