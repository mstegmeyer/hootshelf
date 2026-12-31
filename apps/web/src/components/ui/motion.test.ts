import { describe, expect, it } from "vitest";

const sources = import.meta.glob<string>("/src/**/*.tsx", {
  query: "?raw",
  import: "default",
  eager: true,
});

const springs = ["snap", "bounce", "settle"];
const isFade = (property: string) =>
  /^(opacity|fill|stroke|box-shadow|([a-z-]+-)?color)$/.test(property);

/** The value of `[transition:…]`, one part for each property. */
const isRightInBrackets = (value: string) =>
  value.split(/,(?![^(]*\))/).every((part) => {
    const [property = "", ...rest] = part.split("_");
    return (
      rest.every((word) => word.startsWith("var(--")) &&
      (isFade(property) ||
        springs.some(
          (name) =>
            rest.includes(`var(--d-${name})`) &&
            rest.includes(`var(--ease-${name})`),
        ))
    );
  });

/**
 * The classes that bring a time or a curve of their own, or move without the
 * time and the curve of one spring: they would then take the time of a fade,
 * which reduced motion leaves as it is.
 */
function wrongMotion(text: string) {
  const classes = text.split(/[\s"`]+/);

  const isWrong = (whole: string) => {
    const [, variants = "", name = ""] =
      /^((?:(?:\[[^\]]*\]|[^:[\]])+:)*)(.*?)!?$/.exec(whole) ?? [];
    const has = (other: string) =>
      classes.includes(variants + other) || classes.includes(other);
    const [, kind, value = ""] =
      /^(duration|delay|ease|animate|transition)-(.+)$/.exec(
        name === "transition" ? "transition-all" : name,
      ) ?? [];

    if (name.startsWith("[transition:"))
      return !isRightInBrackets(name.slice("[transition:".length, -1));
    if (/^\[(transition|animation)/.test(name)) return true;
    if (kind === "duration") return !/^\(--d-[a-z]+\)$/.test(value);
    if (kind === "delay") return !value.startsWith("(--");
    if (kind === "ease") return !springs.includes(value);
    if (kind === "animate") return value.startsWith("[");
    if (kind === "transition") {
      if (["none", "colors", "opacity", "shadow"].includes(value)) return false;
      const properties = /^\[(.+)\]$/.exec(value)?.[1]?.split(",");
      if (properties?.every(isFade)) return false;
      return !springs.some(
        (spring) => has(`duration-(--d-${spring})`) && has(`ease-${spring}`),
      );
    }
    return false;
  };
  return classes.filter(isWrong);
}

describe("wrongMotion", () => {
  it.each([
    "transition-colors",
    "transition-none!",
    "transition-opacity duration-(--d-quick)",
    "transition-[opacity,color]",
    "transition-[background-color] duration-(--d-quick)",
    "transition-transform duration-(--d-snap) ease-snap",
    "ease-settle p-2 duration-(--d-settle) transition-[width,height]",
    "md:transition-transform md:duration-(--d-snap) md:ease-snap",
    "data-[swipe=cancel]:transition-transform duration-(--d-snap) ease-snap",
    "`transition-transform duration-(--d-snap) ease-snap {open}`",
    "[transition:scale_var(--d-snap)_var(--ease-snap),color_var(--d-quick)]",
    "[transition:opacity_var(--d-quick)_var(--ring-delay)]",
    "has-[>svg]:animate-none [&>svg]:animate-icon-out",
    "delay-(--ring-delay)",
    "release-notes increase-1",
  ])("lets `%s` through", (classes) => {
    expect(wrongMotion(classes)).toEqual([]);
  });

  it.each([
    "transition",
    "md:transition",
    "`transition {open}`",
    "duration-300",
    "delay-[80ms]",
    "ease-in-out",
    "ease-linear",
    "ease-[cubic-bezier(1,0,0,1)]",
    "animate-[pop_200ms]",
    "transition-transform",
    "transition-all duration-(--d-quick)",
    "transition-[width] duration-(--d-snap) ease-settle",
    "transition-[opacity,scale] duration-(--d-quick)",
    "transition-transform md:duration-(--d-snap) md:ease-snap",
    "[transition:scale_200ms]",
    "[transition:width_var(--d-snap)_ease-out]",
    "[transition:scale_var(--d-quick)]",
    "[transition:color_var(--d-quick),scale_var(--d-snap)]",
    "[transition-duration:200ms]",
    "[animation:pop_200ms]",
  ])("refuses `%s`", (classes) => {
    expect(wrongMotion(classes)).not.toEqual([]);
  });
});

/*
 * Reads what stands in backticks or, on one line, in double quotes: a
 * double-quoted class string over several lines gets past it.
 */
it("whatever moves takes its time and its curve from `styles.css`", () => {
  const offenders = Object.entries(sources).flatMap(([file, source]) =>
    [...source.matchAll(/"[^"\n]*"|`[^`]*`/g)].flatMap(([text]) =>
      wrongMotion(text).map((wrong) => `${file}: ${wrong}`),
    ),
  );
  expect(offenders).toEqual([]);
});
