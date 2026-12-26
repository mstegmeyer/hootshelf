import {
  type BookNames,
  type PatternWord,
  trackParts,
  wordsOf,
} from "@hootshelf/core";

const herbert = {
  author: "Frank Herbert",
  authorSort: "Herbert, Frank",
  language: "en",
};
export const dune: BookNames = {
  ...herbert,
  title: "Dune",
  series: "Dune",
  number: 1,
  year: 1965,
};
export const duneMessiah: BookNames = {
  ...herbert,
  title: "Dune Messiah",
  series: "Dune",
  number: 2,
  year: 1969,
};
export const whitePlague: BookNames = {
  ...herbert,
  title: "The White Plague",
  series: null,
  number: null,
  year: 1982,
};
const effiBriest: BookNames = {
  author: "Theodor Fontane",
  authorSort: "Fontane, Theodor",
  title: "Effi Briest",
  series: null,
  number: null,
  year: 1896,
  language: "de",
};

export const ebooks = [
  { book: dune, ending: ".epub" },
  { book: duneMessiah, ending: ".epub" },
  { book: whitePlague, ending: ".epub" },
  { book: effiBriest, ending: ".pdf" },
];

export const singleFileAudiobooks = [
  { book: dune, ending: ".m4b" },
  { book: effiBriest, ending: ".m4b" },
];

const firstChapter = "Chapter 1";

export const trackedAudiobooks = [
  { book: duneMessiah, firstTrack: firstChapter, more: 13, ending: ".mp3" },
  { book: whitePlague, firstTrack: "Prologue", more: 18, ending: ".mp3" },
];

// Below the folder of the title every word can stand, the track's ones too.
const exampleOf = (word: PatternWord) =>
  trackParts(`{title}/{${word}}`, duneMessiah, [{ title: firstChapter }])
    .files[0]?.[0];

/** What each word stands for in Dune Messiah. */
export const wordExamples = Object.fromEntries(
  wordsOf("tracks").map((word) => [word, exampleOf(word)]),
) as Record<PatternWord, string>;
