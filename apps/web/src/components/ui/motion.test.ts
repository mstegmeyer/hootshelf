import { expect, it } from "vitest";

const sources = import.meta.glob<string>("/src/**/*.tsx", {
  query: "?raw",
  import: "default",
  eager: true,
});

const ownMotion = {
  time: /(?<![\w-])(?:duration|delay)-(?!\(--)[\w[]\S*/g,
  curve: /(?<![\w-])ease-(?!(?:snap|bounce|settle)(?![\w-]))[\w[(]\S*/g,
  "in brackets":
    /(?<![\w-])animate-\[[^\]]*\]|\[(?:transition|animation)[^\]]*\d+m?s\b[^\]]*\]/g,
  // Would move whatever changes, without a word about it.
  "bare transition": /"(?:[^"\n]*[\s:])?transition(?=[\s"])[^"\n]*"/g,
  // Without a time of its own it takes that of a fade, which reduced motion
  // leaves as it is.
  movement:
    /(?<![^\s"])([^\s"]*)(?<![\w-])transition-(?:all|transform|\[[^\]]*\])(?! \1duration-\(--d-(snap|bounce|settle)\) \1ease-\2(?![\w-]))/g,
};

it("whatever moves takes its time and its curve from `styles.css`", () => {
  const offenders = Object.entries(sources).flatMap(([file, source]) =>
    Object.entries(ownMotion).flatMap(([what, pattern]) =>
      [...source.matchAll(pattern)].map(
        ([match]) => `${file}: ${what}: ${match}`,
      ),
    ),
  );
  expect(offenders).toEqual([]);
});
