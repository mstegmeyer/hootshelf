import { expect, it } from "vitest";
import { nextRoom } from "./message-room.ts";

it.each([
  ["grows when a message comes", { room: 0, wanted: 62, beyond: -40 }, 62],
  ["goes with the message", { room: 62, wanted: 0, beyond: 300 }, 0],
  ["goes at the end of the page itself", { room: 62, wanted: 0, beyond: 0 }, 0],
  [
    "stays for who has scrolled into it",
    { room: 62, wanted: 0, beyond: -20 },
    62,
  ],
  [
    "stays for who reads beside a lower one",
    { room: 82, wanted: 62, beyond: -70 },
    82,
  ],
  [
    "shrinks to a lower one below the screen",
    { room: 82, wanted: 62, beyond: -62 },
    62,
  ],
])("the room below a page %s", (_, { room, wanted, beyond }, expected) => {
  expect(nextRoom(room, wanted, beyond)).toBe(expected);
});
