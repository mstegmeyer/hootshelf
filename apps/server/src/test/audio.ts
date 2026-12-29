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

function frameOf(id: string, body: Buffer) {
  const head = Buffer.alloc(10);
  head.write(id, 0, "latin1");
  head.writeUInt32BE(body.length, 4);
  return Buffer.concat([head, body]);
}

/** Copies an MP3 fixture to `to` with `body` as the only frame of its tag. */
function copyWithFrame(name: string, to: string, id: string, body: Buffer) {
  const mp3 = readFileSync(join(fixtures, name));
  const audio =
    mp3.toString("latin1", 0, 3) === "ID3"
      ? mp3.subarray(10 + syncsafe(mp3, 6))
      : mp3;
  const frame = frameOf(id, body);
  const size = frame.length;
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
  writeFileSync(to, Buffer.concat([header, frame, audio]));
}

/**
 * Copies an MP3 fixture to `to` with its ID3 tag replaced by one that holds
 * only a picture, whose tag claims the media type `type`.
 */
export function copyWithPicture(
  name: string,
  to: string,
  picture: { type: string; data: Uint8Array },
) {
  // ID3v2.3 APIC: text encoding, media type, picture type, description.
  const body = Buffer.concat([
    Buffer.from([0]),
    Buffer.from(`${picture.type}\0`, "latin1"),
    Buffer.from([3, 0]),
    picture.data,
  ]);
  copyWithFrame(name, to, "APIC", body);
}

/** Copies an MP3 fixture to `to` with `composer` as its composer. */
export function copyWithComposer(name: string, to: string, composer: string) {
  copyWithFrame(name, to, "TCOM", Buffer.from(`\0${composer}`, "latin1"));
}

/** Copies an MP3 fixture to `to` with one chapter, which has the title `title`. */
export function copyWithChapter(name: string, to: string, title: string) {
  // ID3v2 CHAP: element id, start and end in milliseconds and in bytes (all
  // ones for none), then frames of the chapter's own.
  const times = Buffer.alloc(16, 0xff);
  times.writeUInt32BE(0, 0);
  times.writeUInt32BE(1000, 4);
  const titled = frameOf("TIT2", Buffer.from(`\0${title}`, "latin1"));
  const id = Buffer.from("one\0", "latin1");
  copyWithFrame(name, to, "CHAP", Buffer.concat([id, times, titled]));
}

/** Copies an MP3 or M4B fixture to `to` with `album` as its album. */
export function copyWithAlbum(name: string, to: string, album: string) {
  if (name.endsWith(".m4b")) copyWithToneTags(name, to, {}, { "©alb": album });
  else copyWithFrame(name, to, "TALB", Buffer.from(`\0${album}`, "latin1"));
}

const atom = (type: string, ...parts: Uint8Array[]) => {
  const body = Buffer.concat(parts);
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length + 8, 0);
  head.write(type, 4, "latin1");
  return Buffer.concat([head, body]);
};

const textData = (text: string) =>
  atom("data", Buffer.from([0, 0, 0, 1, 0, 0, 0, 0]), Buffer.from(text));

const versioned = (type: string, text: string) =>
  atom(type, Buffer.alloc(4), Buffer.from(text));

function mapAtoms(
  bytes: Buffer,
  map: (type: string, body: Buffer) => Buffer | null,
) {
  const parts: Buffer[] = [];
  for (let at = 0; at + 8 <= bytes.length; ) {
    const size = bytes.readUInt32BE(at);
    const type = bytes.toString("latin1", at + 4, at + 8);
    const body = map(type, bytes.subarray(at + 8, at + size));
    if (body) parts.push(atom(type, body));
    at += size;
  }
  return Buffer.concat(parts);
}

/** Replaces the items of an M4B's tag list that `items` names, and adds the rest. */
function withItems(m4b: Buffer, items: Buffer[]) {
  const replaced = new Set(
    items
      .map((item) => item.toString("latin1", 4, 8))
      .filter((type) => type !== "----"),
  );
  const into = (bytes: Buffer, path: string[]): Buffer =>
    mapAtoms(bytes, (type, body) => {
      if (type !== path[0]) return body;
      if (type === "ilst") {
        const kept = mapAtoms(body, (item, held) =>
          replaced.has(item) ? null : held,
        );
        return Buffer.concat([kept, ...items]);
      }
      const before = type === "meta" ? 4 : 0;
      return Buffer.concat([
        body.subarray(0, before),
        into(body.subarray(before), path.slice(1)),
      ]);
    });
  return into(m4b, ["moov", "udta", "meta", "ilst"]);
}

/**
 * Copies an M4B fixture to `to` with tags as Libation writes them: `tone`
 * under its own domain, `common` (`©nam`, `©alb`, `©ART`) in place of the
 * fixture's.
 */
export function copyWithToneTags(
  name: string,
  to: string,
  tone: Record<string, string>,
  common: Record<string, string> = {},
) {
  const items = [
    ...Object.entries(common).map(([type, text]) => atom(type, textData(text))),
    ...Object.entries(tone).map(([key, text]) =>
      atom(
        "----",
        versioned("mean", "com.pilabor.tone"),
        versioned("name", key),
        textData(text),
      ),
    ),
  ];
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, withItems(readFileSync(join(fixtures, name)), items));
}
