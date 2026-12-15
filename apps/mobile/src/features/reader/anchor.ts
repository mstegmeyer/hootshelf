/**
 * The place to return to after the text relays out (text size, typeface, line
 * spacing, margins, columns). The engine keeps its scroll offset through a
 * relayout, not its place, and reports where that left it. That report says
 * the new layout stands, so it is the moment to go back; it and the others of
 * that moment are the engine's doing and must not replace the place the reader
 * was at, or several changes in a row would walk away from it.
 */
export type Anchor<P> = { place: P | null; settlesAt: number; owed: boolean };

const settlesWithin = 1000;

export function startAnchor<P>(): Anchor<P> {
  return { place: null, settlesAt: 0, owed: false };
}

export function relaidOut<P>(anchor: Anchor<P>, now: number): Anchor<P> {
  return { ...anchor, settlesAt: now + settlesWithin, owed: true };
}

/** The anchor after the engine reported `place`, and where to send the engine back to, if anywhere. */
export function arrivedAt<P>(
  anchor: Anchor<P>,
  place: P,
  now: number,
): { anchor: Anchor<P>; returnTo: P | null } {
  if (now >= anchor.settlesAt) {
    return { anchor: { place, settlesAt: 0, owed: false }, returnTo: null };
  }
  if (!anchor.owed || anchor.place === null) {
    return { anchor: { ...anchor, owed: false }, returnTo: null };
  }
  // The way back takes its own moment to arrive.
  return {
    anchor: { ...anchor, owed: false, settlesAt: now + settlesWithin },
    returnTo: anchor.place,
  };
}
