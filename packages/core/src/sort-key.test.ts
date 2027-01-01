import { expect, test } from "vitest";
import { guessSortKey } from "./sort-key.ts";

test("sorts by the surname, particles and all", () => {
  expect(guessSortKey(["Ursula K. Le Guin"])).toBe("Le Guin, Ursula K.");
  expect(guessSortKey(["Homer"])).toBe("Homer");
  expect(guessSortKey(["Herbert, Frank"])).toBe("Herbert, Frank");
});
