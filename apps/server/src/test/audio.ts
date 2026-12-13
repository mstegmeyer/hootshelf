import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const fixtures = join(
  import.meta.dirname,
  "..",
  "features",
  "audiobooks",
  "fixtures",
);

/** Copies a committed audio fixture to `to`, making its folder. */
export function copyFixture(name: string, to: string) {
  mkdirSync(dirname(to), { recursive: true });
  cpSync(join(fixtures, name), to);
}

const syncsafe = (bytes: Uint8Array, at: number) =>
  ((bytes[at] ?? 0) << 21) |
  ((bytes[at + 1] ?? 0) << 14) |
  ((bytes[at + 2] ?? 0) << 7) |
  (bytes[at + 3] ?? 0);

/**
 * Copies an MP3 fixture to `to` with its ID3 tag replaced by one that holds
 * only a picture, whose tag claims the media type `type`.
 */
export function copyWithPicture(
  name: string,
  to: string,
  picture: { type: string; data: Uint8Array },
) {
  const mp3 = readFileSync(join(fixtures, name));
  const audio =
    mp3.toString("latin1", 0, 3) === "ID3"
      ? mp3.subarray(10 + syncsafe(mp3, 6))
      : mp3;
  // ID3v2.3 APIC: text encoding, media type, picture type, description.
  const body = Buffer.concat([
    Buffer.from([0]),
    Buffer.from(`${picture.type}\0`, "latin1"),
    Buffer.from([3, 0]),
    picture.data,
  ]);
  const frame = Buffer.alloc(10);
  frame.write("APIC", 0, "latin1");
  frame.writeUInt32BE(body.length, 4);
  const size = frame.length + body.length;
  const header = Buffer.from([
    0x49,
    0x44,
    0x33,
    3,
    0,
    0,
    (size >> 21) & 0x7f,
    (size >> 14) & 0x7f,
    (size >> 7) & 0x7f,
    size & 0x7f,
  ]);
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, Buffer.concat([header, frame, body, audio]));
}
