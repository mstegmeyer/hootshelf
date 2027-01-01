import { expect, it } from "vitest";
import { snackBottom } from "./snack-place.ts";

const phone = { windowHeight: 800, top: 120, bars: 100, height: 54 };
const typedAt = (y: number, height = 44) => ({ y, height });

it.each([
  ["above the tab bars", { keyboard: 0, field: null }, 108],
  ["above a keyboard that reaches higher", { keyboard: 300, field: null }, 308],
  ["above the bars over a small keyboard", { keyboard: 60, field: null }, 108],
  // The keyboard ends at 500 from above, the message reaches from 438 to 492.
  ["there too under the field", { keyboard: 300, field: typedAt(380) }, 308],
  [
    "above the field it would cover",
    { keyboard: 300, field: typedAt(440) },
    368,
  ],
  [
    "above one that it would only touch",
    { keyboard: 300, field: typedAt(390) },
    418,
  ],
  // Behind the keyboard nobody sees it anyway.
  [
    "there too over a field that is hidden",
    { keyboard: 300, field: typedAt(520) },
    308,
  ],
  [
    "over the field where nothing is left above it",
    { keyboard: 300, field: typedAt(130, 350) },
    308,
  ],
])("puts a message %s", (_, { keyboard, field }, expected) => {
  expect(snackBottom({ ...phone, keyboard, field })).toBe(expected);
});

it("keeps clear of a field that is lower than measured", () => {
  const field = typedAt(370);
  const place = { ...phone, keyboard: 300, field };
  expect(snackBottom(place)).toBe(308);
  expect(snackBottom({ ...place, lowerBy: 70 })).toBe(438);
});
