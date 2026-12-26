import { describe, expect, test } from "vitest";
import { findOptions, isNewName, mostUsed, recentPeople } from "./pick-list.ts";

const labels = (options: { label: string }[]) => options.map((o) => o.label);

describe("findOptions", () => {
  const options = [
    "Children's book",
    "Historical novel",
    "Novel",
    "Poésie",
  ].map((label) => ({ label }));

  test("puts those starting with the search first", () => {
    expect(labels(findOptions(options, "novel"))).toEqual([
      "Novel",
      "Historical novel",
    ]);
    expect(labels(findOptions(options, " HI "))).toEqual([
      "Historical novel",
      "Children's book",
    ]);
  });

  test("ignores accents, and keeps the order without a search", () => {
    expect(labels(findOptions(options, "poe"))).toEqual(["Poésie"]);
    expect(findOptions(options, " ")).toEqual(options);
    expect(findOptions(options, "xyz")).toEqual([]);
  });
});

test("the most used options are the three that most books have", () => {
  const options = [
    { id: "a", count: 1 },
    { id: "b", count: 0 },
    { id: "c", count: 7 },
    { id: "d", count: 1 },
    { id: "e", count: 3 },
  ];
  expect(mostUsed(options).map((o) => o.id)).toEqual(["c", "e", "a"]);
  expect(mostUsed([{ count: 0 }])).toEqual([]);
});

describe("recentPeople", () => {
  const person = (id: string, lastLoanOn: string | null) => ({
    id,
    lastLoanOn,
  });
  const people = [
    person("anna", null),
    person("ben", "2026-12-01"),
    person("carla", "2025-03-01"),
    person("david", "2026-12-20"),
    person("emil", null),
    person("frieda", "2024-01-01"),
  ];
  const ids = (chosen?: string) =>
    recentPeople(people, chosen).map((p) => p.id);

  test("offers those with the latest loans", () => {
    expect(ids()).toEqual(["david", "ben", "carla", "frieda"]);
    expect(ids("carla")).toEqual(["david", "ben", "carla", "frieda"]);
  });

  test("puts a chosen person who is not among them in front", () => {
    expect(ids("emil")).toEqual(["emil", "david", "ben", "carla", "frieda"]);
  });

  test("offers everyone, in their order, when they are few", () => {
    expect(recentPeople(people.slice(0, 4), undefined)).toEqual(
      people.slice(0, 4),
    );
  });
});

test("a name is new unless someone has it, ignoring case and accents", () => {
  const people = [{ name: "Zoë" }];
  expect(isNewName(people, " zoe ")).toBe(false);
  expect(isNewName(people, "Zo")).toBe(true);
  expect(isNewName(people, "  ")).toBe(false);
});
