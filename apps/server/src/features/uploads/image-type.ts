/** The image types a cover is served as. */
export const imageTypes = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
] as const;

export type ImageType = (typeof imageTypes)[number];

const signatures: [string, ImageType][] = [
  ["\xff\xd8\xff", "image/jpeg"],
  ["\x89PNG\r\n\x1a\n", "image/png"],
  ["GIF87a", "image/gif"],
  ["GIF89a", "image/gif"],
];

/** The media type of an image by its first bytes; null for anything else. */
export function imageTypeOf(bytes: Uint8Array): ImageType | null {
  const head = Buffer.from(bytes.subarray(0, 12)).toString("latin1");
  const found = signatures.find(([start]) => head.startsWith(start));
  if (found) return found[1];
  return head.startsWith("RIFF") && head.slice(8, 12) === "WEBP"
    ? "image/webp"
    : null;
}
