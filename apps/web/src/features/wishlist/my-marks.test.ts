import { describe, expect, it } from "vitest";
import { maxMarks, myMarks, newMarkId, rememberMark } from "./my-marks";

function memory() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
}

describe("my marks", () => {
  it("makes ids the server takes, each a new one", () => {
    expect(newMarkId()).toMatch(/^[a-f0-9]{32}$/);
    expect(newMarkId()).not.toBe(newMarkId());
  });

  it("remembers the latest ones, few enough for a request header", () => {
    const storage = memory();
    expect(myMarks(storage)).toEqual([]);
    for (let i = 0; i <= maxMarks; i++) rememberMark(`mark${i}`, storage);
    const kept = myMarks(storage);
    expect(kept).toHaveLength(maxMarks);
    expect(kept[0]).toBe("mark1");
    expect(kept.at(-1)).toBe(`mark${maxMarks}`);
  });

  it("does without a browser that stores nothing", () => {
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    rememberMark("mark", blocked);
    expect(myMarks(blocked)).toEqual([]);
  });
});
