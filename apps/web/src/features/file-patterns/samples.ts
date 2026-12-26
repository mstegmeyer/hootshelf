import type { BookNames, PatternWord } from "@hootshelf/core";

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

export const trackedAudiobooks = [
  { book: duneMessiah, firstTrack: "Chapter 1", more: 13, ending: ".mp3" },
  { book: whitePlague, firstTrack: "Prologue", more: 18, ending: ".mp3" },
];

/** What each word stands for in Dune Messiah. */
export const wordExamples: Record<PatternWord, string> = {
  author: "Frank Herbert",
  author_sort: "Herbert, Frank",
  title: "Dune Messiah",
  series: "Dune",
  number: "02",
  year: "1969",
  language: "en",
  track: "01",
  track_title: "Chapter 1",
};
