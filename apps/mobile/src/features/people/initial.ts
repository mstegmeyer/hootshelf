const isRegional = (point: number) => point >= 0x1f1e6 && point <= 0x1f1ff;

/** Whether a code point only changes the sign before it. */
const isPartOfSign = (point: number) =>
  (point >= 0x300 && point <= 0x36f) ||
  point === 0xfe0f ||
  point === 0x20e3 ||
  (point >= 0x1f3fb && point <= 0x1f3ff) ||
  (point >= 0xe0020 && point <= 0xe007f);

const zeroWidthJoiner = 0x200d;

/**
 * What stands in a person's round picture: the first letter of the name, or the
 * whole first emoji, which can be many code points. Hermes has no
 * `Intl.Segmenter`, and a part of an emoji is another one or a box.
 */
export function initialOf(name: string): string {
  const signs = [...name.trim()];
  const pointAt = (at: number) => signs[at]?.codePointAt(0) ?? 0;
  let end = 1;
  if (isRegional(pointAt(0)) && isRegional(pointAt(1))) end = 2;
  while (end < signs.length) {
    if (pointAt(end) === zeroWidthJoiner) end += 2;
    else if (isPartOfSign(pointAt(end))) end += 1;
    else break;
  }
  return signs.slice(0, end).join("").toUpperCase();
}
