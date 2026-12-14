import { describe, expect, it } from "vitest";
import { fold } from "./fold.ts";

describe("fold", () => {
  it.each([
    ["Émile", "emile"],
    ["ÉMILE", "emile"],
    ["Émile", "emile"],
    ["Müller", "muller"],
    ["Äpfel", "apfel"],
    ["Strauß", "strauss"],
    ["STRAUẞ", "strauss"],
    ["Encyclopædia", "encyclopaedia"],
    ["Œuvres", "oeuvres"],
    ["Søren", "soren"],
    ["Łódź", "lodz"],
    ["Đurić", "duric"],
    ["100% Fun_Facts", "100% fun_facts"],
    ["́̈", ""],
  ])("folds %j to %j", (text, folded) => {
    expect(fold(text)).toBe(folded);
  });
});
