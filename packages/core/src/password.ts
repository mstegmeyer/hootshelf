/**
 * The characters of a generated password: letters and digits without the
 * ones that are easily mistaken for each other (`0 O 1 l I`), so it can be
 * read aloud or typed from a note.
 */
export const passwordAlphabet =
  "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const groups = 3;
const groupLength = 4;

/**
 * A random password for a new or reset account, 12 characters in groups of
 * four: `xxxx-xxxx-xxxx`. Takes its randomness from `fill`, evenly over the
 * alphabet.
 */
export function generatePassword(
  fill: (bytes: Uint8Array<ArrayBuffer>) => void,
): string {
  const count = groups * groupLength;
  // Bytes at or above the largest multiple of the alphabet's length would
  // favour its first characters, so they are drawn again.
  const limit = 256 - (256 % passwordAlphabet.length);
  const chars: string[] = [];
  const bytes = new Uint8Array(count * 2);
  while (chars.length < count) {
    fill(bytes);
    for (const byte of bytes) {
      if (byte >= limit) continue;
      chars.push(passwordAlphabet.charAt(byte % passwordAlphabet.length));
      if (chars.length === count) break;
    }
  }
  return Array.from({ length: groups }, (_, group) =>
    chars.slice(group * groupLength, (group + 1) * groupLength).join(""),
  ).join("-");
}
