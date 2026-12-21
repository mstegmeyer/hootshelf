export type HitMark<L> = {
  id: string;
  locator: L;
  style: { type: "highlight"; tint: string };
};

/**
 * The reader's decoration group for the search hit it went to. The group is
 * sent also when nothing is marked: Readium only changes the groups it is
 * given, so leaving it out would keep the old mark on its page.
 */
export function hitMarks<L>(
  hit: L | null,
  tint: string,
): { name: string; decorations: HitMark<L>[] }[] {
  return [
    {
      name: "search",
      decorations: hit
        ? [{ id: "hit", locator: hit, style: { type: "highlight", tint } }]
        : [],
    },
  ];
}
