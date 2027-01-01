/** Between a message and what it stands above. */
export const snackGap = 8;

/**
 * How far from the window's lower edge a message stands: above the tab bars, or
 * above the keyboard where that reaches higher. The field that is typed in is
 * not covered there as long as the message has room above it.
 */
export function snackBottom({
  bars,
  keyboard,
  height,
  field,
  lowerBy = 0,
  windowHeight,
  top,
}: {
  /** How far the tab bars and the keyboard reach, from the lower edge. */
  bars: number;
  keyboard: number;
  /** The message's own. */
  height: number;
  /** The field that is typed in, from the upper edge. */
  field: { y: number; height: number } | null;
  /** How much lower than measured the field may be. */
  lowerBy?: number;
  windowHeight: number;
  /** How far down what has to stay free reaches, from the upper edge. */
  top: number;
}) {
  const usual = Math.max(bars, keyboard) + snackGap;
  const keyboardTop = windowHeight - keyboard;
  if (!field || field.y >= keyboardTop) return usual;
  const messageTop = windowHeight - usual - height;
  if (field.y + field.height + lowerBy + snackGap <= messageTop) return usual;
  const aboveField = windowHeight - field.y + snackGap;
  return windowHeight - aboveField - height >= top ? aboveField : usual;
}
