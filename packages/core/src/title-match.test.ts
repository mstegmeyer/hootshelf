import { describe, expect, it } from "vitest";
import {
  isSureMatch,
  mayBeSameBook,
  searchQuery,
  sharesMainTitle,
  withoutBrackets,
} from "./title-match.ts";

const found = (
  title: string,
  author: string,
  subtitle: string | null = null,
) => ({ title, subtitle, authors: [author] });
const file = (title: string, ...authors: string[]) => ({ title, authors });

describe("the search for a book by title and author", () => {
  it.each([
    [file("Der Vorleser", "Bernhard Schlink"), "Der Vorleser Bernhard Schlink"],
    [
      file("Pretty Lies (Book 2) (German Edition)", "Mackenzie, Elena"),
      "Pretty Lies Mackenzie Elena",
    ],
    [
      file("Off Campus 02 - The Mistake", "Elle Kennedy"),
      "The Mistake Elle Kennedy",
    ],
    [file("The Goal: A Novel", "By Elle Kennedy"), "The Goal Elle Kennedy"],
    [
      file("004 - Der Thron der Finsternis", "Peter V. Brett"),
      "Der Thron der Finsternis Peter Brett",
    ],
    [file("1984 - Roman", "George Orwell"), "1984 George Orwell"],
    [
      file("Fahrenheit 451 - Roman", "Ray Bradbury"),
      "Fahrenheit 451 Ray Bradbury",
    ],
    [
      file("A Game of Thrones", "George R. R. Martin"),
      "A Game of Thrones George Martin",
    ],
    [file("(Untitled)"), "(Untitled)"],
  ])("leaves out what catalogues do not have: %o", (wanted, query) => {
    expect(searchQuery(wanted)).toBe(query);
  });
});

describe("a sure match", () => {
  it.each([
    [
      file("Der Vorleser", "Bernhard Schlink"),
      found("Der Vorleser", "Bernhard Schlink"),
    ],
    [
      file("DER VORLESER", "Schlink, Bernhard"),
      found("Der Vorleser", "Bernhard Schlink", "Roman"),
    ],
    [
      file("Moby-Dick; or, The Whale", "H. Melville"),
      found("Moby Dick or the Whale", "Herman Melville"),
    ],
    [
      file("Verbrechen und Strafe*", "Dostojewski"),
      found("Verbrechen und Strafe", "Fjodor M. Dostojewski"),
    ],
    [
      file("The Legacy (Off-Campus Book 5)", "Elle Kennedy"),
      found("The Legacy", "Elle Kennedy"),
    ],
    [
      file("The Chase: Briar U", "Kennedy, Elle"),
      found("The Chase", "Elle Kennedy"),
    ],
    [
      file("Hartland - Zu Fuß", "Wolfgang Büscher"),
      found("Hartland", "Wolfgang Buscher", "Zu Fuß"),
    ],
    [
      file("The Catcher in the Rye", "J.D. Salinger"),
      found("The Catcher in the Rye", "Jerome David Salinger"),
    ],
    [
      file("Manifest", "Karl Marx, Friedrich Engels"),
      found("Manifest", "Karl Marx"),
    ],
  ])("fits in title and author: %o", (wanted, candidate) => {
    expect(isSureMatch(wanted, candidate)).toBe(true);
  });

  it.each([
    [
      "another title",
      file("Dune", "Frank Herbert"),
      found("Dune Messiah", "Frank Herbert"),
    ],
    [
      "another author",
      file("The Goal", "Elle Kennedy"),
      found("The Goal", "Eliyahu Goldratt"),
    ],
    [
      "only the initial in common",
      file("Emma", "J. Austen"),
      found("Emma", "Jane Smith"),
    ],
    ["no author in the file", file("Manual"), found("Manual", "Someone")],
    [
      "the same series title before other subtitles",
      file("Star Wars: Dark Force Rising", "Timothy Zahn"),
      found("Star Wars", "Timothy Zahn", "Heir to the Empire"),
    ],
    ["nothing to compare", file("???", "Someone"), found("!!!", "Someone")],
  ])("is not %s", (_, wanted, candidate) => {
    expect(isSureMatch(wanted, candidate)).toBe(false);
  });
});

it("tells the book's own printed ISBN from another book's by the main title", () => {
  const wanted = file(
    "The Perfect Wife: The explosive new thriller",
    "JP Delaney",
  );
  expect(
    sharesMainTitle(
      wanted,
      found("The Perfect Wife", "J. P. Delaney", "A Novel"),
    ),
  ).toBe(true);
  expect(
    sharesMainTitle(wanted, found("The Girl Before", "J. P. Delaney")),
  ).toBe(false);
});

describe("the book of an ISBN", () => {
  it.each([
    ["with the title", file("Mr Fox", "Unknown"), found("Mr. Fox", "R. Dahl")],
    [
      "translated, with the author",
      file("Der Schwarm", "Schätzing, Frank"),
      found("The Swarm", "Frank Schätzing"),
    ],
    [
      "with another of the authors",
      file("Good Omens (Roman)", "Neil Gaiman", "Terry Pratchett"),
      found("Ein gutes Omen", "Terry Pratchett"),
    ],
  ])("may be the file's %s", (_, wanted, other) => {
    expect(mayBeSameBook(wanted, other)).toBe(true);
  });

  it.each([[file("Der Vorleser", "Bernhard Schlink")], [file("Der Vorleser")]])(
    "is another when neither title nor author fits",
    (wanted) => {
      expect(mayBeSameBook(wanted, found("Mr. Fox", "Roald Dahl"))).toBe(false);
    },
  );
});

it("reads a title of many spaces and brackets in no time", () => {
  const title = `A${" ".repeat(50_000)}(${" ".repeat(50_000)}B`;
  const start = performance.now();
  searchQuery(file(title));
  expect(performance.now() - start).toBeLessThan(500);
});

it.each([
  ["The Mistake (Off-Campus Book 2) (German Edition)", "The Mistake"],
  ["Emma [Annotated] ** ", "Emma"],
  ["Emma* (1)", "Emma*"],
  ["Emma *", "Emma *"],
  ["Emma (1) more", "Emma (1) more"],
  ["Emma (a (b))", "Emma (a (b))"],
  ["Emma 1)", "Emma 1)"],
  ["(500) (Days)", "(500)"],
  ["", ""],
])("takes the brackets off the end of '%s'", (title, bare) => {
  expect(withoutBrackets(title)).toBe(bare);
});

it("takes thousands of brackets off a title in no time", () => {
  const start = performance.now();
  expect(withoutBrackets(`A${"()".repeat(50_000)}`)).toBe("A");
  expect(performance.now() - start).toBeLessThan(500);
});
