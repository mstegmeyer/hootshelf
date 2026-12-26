// The made-up household of the README's screenshots and of the demo instance.
// The books' details are written out here so the pictures do not change with
// the catalogues; only the covers are looked up. No imports: the server bundle
// carries this file.

export type Place = "living" | "bigShelf" | "windowSill" | "study" | "bedroom";

export type DemoBook = {
  key: string;
  isbn: string;
  title: string;
  authors: string[];
  pages: number;
  year: number;
  language: "en" | "de";
  /** A built-in genre's key. */
  genre: string;
  place: Place;
  format: "paperback" | "hardcover";
  description?: string;
};

/** Oldest first: the Library shows the most recently added book first. */
export const owned: DemoBook[] = [
  {
    key: "parfum",
    isbn: "9783257228007",
    title: "Das Parfum",
    authors: ["Patrick Süskind"],
    pages: 319,
    year: 1994,
    language: "de",
    genre: "historical-novel",
    place: "bigShelf",
    format: "paperback",
  },
  {
    key: "crime",
    isbn: "9780140449136",
    title: "Crime and Punishment",
    authors: ["Fyodor Dostoevsky"],
    pages: 671,
    year: 2003,
    language: "en",
    genre: "classic",
    place: "study",
    format: "paperback",
  },
  {
    key: "schwarm",
    isbn: "9783596164530",
    title: "Der Schwarm",
    authors: ["Frank Schätzing"],
    pages: 987,
    year: 2005,
    language: "de",
    genre: "thriller",
    place: "bigShelf",
    format: "paperback",
  },
  {
    key: "potter",
    isbn: "9780439708180",
    title: "Harry Potter and the Sorcerer's Stone",
    authors: ["J. K. Rowling"],
    pages: 309,
    year: 1999,
    language: "en",
    genre: "childrens-book",
    place: "bedroom",
    format: "paperback",
  },
  {
    key: "davinci",
    isbn: "9780307474278",
    title: "The Da Vinci Code",
    authors: ["Dan Brown"],
    pages: 608,
    year: 2009,
    language: "en",
    genre: "thriller",
    place: "bigShelf",
    format: "paperback",
  },
  {
    key: "faber",
    isbn: "9783518368541",
    title: "Homo faber",
    authors: ["Max Frisch"],
    pages: 202,
    year: 1996,
    language: "de",
    genre: "classic",
    place: "study",
    format: "paperback",
  },
  {
    key: "solitude",
    isbn: "9780060883287",
    title: "One Hundred Years of Solitude",
    authors: ["Gabriel García Márquez"],
    pages: 417,
    year: 2006,
    language: "en",
    genre: "novel",
    place: "bigShelf",
    format: "paperback",
  },
  {
    key: "unendliche",
    isbn: "9783522202602",
    title: "Die unendliche Geschichte",
    authors: ["Michael Ende"],
    pages: 474,
    year: 2019,
    language: "de",
    genre: "fantasy",
    place: "bedroom",
    format: "hardcover",
  },
  {
    key: "hobbit",
    isbn: "9780547928227",
    title: "The Hobbit",
    authors: ["J. R. R. Tolkien"],
    pages: 300,
    year: 2012,
    language: "en",
    genre: "fantasy",
    place: "bigShelf",
    format: "paperback",
  },
  {
    key: "vorleser",
    isbn: "9783257229530",
    title: "Der Vorleser",
    authors: ["Bernhard Schlink"],
    pages: 206,
    year: 1997,
    language: "de",
    genre: "novel",
    place: "study",
    format: "paperback",
  },
  {
    key: "1984",
    isbn: "9780451524935",
    title: "1984",
    authors: ["George Orwell"],
    pages: 328,
    year: 1977,
    language: "en",
    genre: "classic",
    place: "study",
    format: "paperback",
  },
  {
    key: "martian",
    isbn: "9780804139021",
    title: "The Martian",
    authors: ["Andy Weir"],
    pages: 369,
    year: 2014,
    language: "en",
    genre: "science-fiction",
    place: "bigShelf",
    format: "hardcover",
  },
  {
    key: "tschick",
    isbn: "9783499256356",
    title: "Tschick",
    authors: ["Wolfgang Herrndorf"],
    pages: 253,
    year: 2012,
    language: "de",
    genre: "young-adult",
    place: "bedroom",
    format: "paperback",
  },
  {
    key: "sapiens",
    isbn: "9780062316097",
    title: "Sapiens",
    authors: ["Yuval Noah Harari"],
    pages: 464,
    year: 2015,
    language: "en",
    genre: "history",
    place: "study",
    format: "paperback",
  },
  {
    key: "gatsby",
    isbn: "9780743273565",
    title: "The Great Gatsby",
    authors: ["F. Scott Fitzgerald"],
    pages: 208,
    year: 2021,
    language: "en",
    genre: "classic",
    place: "bigShelf",
    format: "hardcover",
  },
  {
    key: "watchmen",
    isbn: "9780930289232",
    title: "Watchmen",
    authors: ["Alan Moore", "Dave Gibbons"],
    pages: 413,
    year: 1987,
    language: "en",
    genre: "comic",
    place: "windowSill",
    format: "paperback",
  },
  {
    key: "thrones",
    isbn: "9780553103540",
    title: "A Game of Thrones",
    authors: ["George R. R. Martin"],
    pages: 806,
    year: 2011,
    language: "en",
    genre: "fantasy",
    place: "bigShelf",
    format: "paperback",
  },
  {
    key: "persepolis",
    isbn: "9780375714573",
    title: "Persepolis",
    authors: ["Marjane Satrapi"],
    pages: 153,
    year: 2004,
    language: "en",
    genre: "comic",
    place: "windowSill",
    format: "paperback",
  },
  {
    key: "kite",
    isbn: "9781594631931",
    title: "The Kite Runner",
    authors: ["Khaled Hosseini"],
    pages: 400,
    year: 2013,
    language: "en",
    genre: "novel",
    place: "bedroom",
    format: "paperback",
  },
  {
    key: "vermessung",
    isbn: "9783499241000",
    title: "Die Vermessung der Welt",
    authors: ["Daniel Kehlmann"],
    pages: 301,
    year: 2008,
    language: "de",
    genre: "historical-novel",
    place: "study",
    format: "paperback",
  },
  {
    key: "mockingbird",
    isbn: "9780061120084",
    title: "To Kill a Mockingbird",
    authors: ["Harper Lee"],
    pages: 323,
    year: 2006,
    language: "en",
    genre: "classic",
    place: "bigShelf",
    format: "paperback",
  },
  {
    key: "hitchhiker",
    isbn: "9780345391803",
    title: "The Hitchhiker's Guide to the Galaxy",
    authors: ["Douglas Adams"],
    pages: 216,
    year: 1995,
    language: "en",
    genre: "science-fiction",
    place: "windowSill",
    format: "paperback",
  },
  {
    key: "salt",
    isbn: "9781476753836",
    title: "Salt, Fat, Acid, Heat",
    authors: ["Samin Nosrat"],
    pages: 480,
    year: 2017,
    language: "en",
    genre: "cookbook",
    place: "living",
    format: "hardcover",
  },
  {
    key: "dune",
    isbn: "9780441172719",
    title: "Dune",
    authors: ["Frank Herbert"],
    pages: 896,
    year: 2020,
    language: "en",
    genre: "science-fiction",
    place: "bigShelf",
    format: "paperback",
    description:
      "On the desert planet Arrakis, the only source of the most valuable substance in the universe, a young heir is drawn into a struggle between noble houses, an empire and the people of the sand.",
  },
];

type NotOwned = Omit<DemoBook, "place" | "format">;

export const borrowed: NotOwned = {
  key: "becoming",
  isbn: "9781524763138",
  title: "Becoming",
  authors: ["Michelle Obama"],
  pages: 448,
  year: 2018,
  language: "en",
  genre: "biography",
};

export const wished: NotOwned = {
  key: "habits",
  isbn: "9780735211292",
  title: "Atomic Habits",
  authors: ["James Clear"],
  pages: 320,
  year: 2018,
  language: "en",
  genre: "guide",
};

export type Member =
  "mara" | "ben" | "theo" | "lea" | "lucia" | "giulia" | "sanne";

/** The audiobooks' keys: their sources in `apps/server/demo`. */
const aesop = "aesop_aesops-fables.m4b";
const fairyTales = "hans-christian-andersen_fairy-tales-and-stories";

/** The day the dates below are written from. */
export const householdToday = "2026-11-16";

/** Book key and the day it was finished. */
export const finished: Record<Member, [book: string, date: string][]> = {
  mara: [
    ["potter", "2025-08-10"],
    ["schwarm", "2025-11-02"],
    ["crime", "2025-12-20"],
    ["hobbit", "2026-01-12"],
    ["vorleser", "2026-01-28"],
    ["1984", "2026-02-19"],
    ["martian", "2026-03-08"],
    ["tschick", "2026-03-30"],
    ["sapiens", "2026-04-21"],
    ["gatsby", "2026-05-17"],
    ["parfum", "2026-06-09"],
    ["watchmen", "2026-06-27"],
    ["thrones", "2026-07-24"],
    ["persepolis", "2026-08-15"],
    ["kite", "2026-09-06"],
    ["vermessung", "2026-09-29"],
    ["mockingbird", "2026-10-20"],
    ["hitchhiker", "2026-11-05"],
  ],
  ben: [
    ["hobbit", "2025-10-04"],
    ["dune", "2026-02-14"],
    ["martian", "2026-04-02"],
    ["hitchhiker", "2026-05-23"],
    ["watchmen", "2026-07-11"],
    ["thrones", "2026-09-19"],
    ["schwarm", "2026-10-25"],
    [fairyTales, "2026-08-03"],
  ],
  theo: [],
  lea: [
    ["gatsby", "2026-03-14"],
    ["parfum", "2026-08-22"],
  ],
  lucia: [
    ["1984", "2026-05-09"],
    ["kite", "2026-10-03"],
  ],
  giulia: [
    ["potter", "2026-04-18"],
    ["mockingbird", "2026-09-12"],
  ],
  sanne: [
    ["martian", "2026-06-20"],
    ["sapiens", "2026-10-11"],
  ],
};

/** Reading goals for the year of the household's day. */
export const goals: {
  member: Member;
  books: number | null;
  pages: number | null;
}[] = [
  { member: "mara", books: 16, pages: 6500 },
  { member: "ben", books: 8, pages: null },
];

/**
 * Ratings (and a few notes) on the finished books above, by book key; a
 * finished book left out has none.
 */
export const reviews: Record<
  Member,
  Record<string, { rating: number; note?: string }>
> = {
  mara: {
    potter: { rating: 4 },
    schwarm: {
      rating: 3,
      note: "Gripping, but a good hundred pages too long.",
    },
    hobbit: { rating: 5 },
    vorleser: { rating: 4 },
    "1984": {
      rating: 5,
      note: "Still chilling. Should be read again every few years.",
    },
    martian: { rating: 5, note: "Laughed out loud on the train." },
    tschick: { rating: 4 },
    sapiens: { rating: 3 },
    gatsby: { rating: 4 },
    parfum: { rating: 4 },
    watchmen: { rating: 3 },
    thrones: { rating: 4 },
    persepolis: { rating: 5 },
    kite: { rating: 5, note: "Heartbreaking.\nHad to put it down twice." },
    mockingbird: { rating: 5 },
    hitchhiker: { rating: 4 },
  },
  ben: {
    hobbit: { rating: 4 },
    dune: { rating: 5, note: "The best world-building I know." },
    martian: { rating: 4 },
    hitchhiker: { rating: 5, note: "Don't panic." },
    watchmen: { rating: 5 },
    thrones: { rating: 3, note: "Too many characters to keep track of." },
    schwarm: { rating: 2 },
  },
  theo: {},
  lea: { parfum: { rating: 5 } },
  lucia: { "1984": { rating: 4 }, kite: { rating: 5 } },
  giulia: { potter: { rating: 5 } },
  sanne: { martian: { rating: 4 }, sapiens: { rating: 4 } },
};

/**
 * Where a progress entry stands: a page, or for an audiobook how far through
 * its length (taken from the imported tracks), saved as a time.
 */
type Reached = { page: number } | { listened: number };

export const reading: {
  member: Member;
  book: string;
  since: string;
  progress: [date: string, at: Reached][];
}[] = [
  {
    member: "mara",
    book: "dune",
    since: "2026-11-06",
    progress: [
      ["2026-11-08", { page: 124 }],
      ["2026-11-11", { page: 287 }],
      ["2026-11-15", { page: 412 }],
    ],
  },
  {
    member: "mara",
    book: "salt",
    since: "2026-10-30",
    progress: [["2026-11-09", { page: 96 }]],
  },
  {
    member: "ben",
    book: "sapiens",
    since: "2026-11-01",
    progress: [["2026-11-14", { page: 210 }]],
  },
  {
    member: "theo",
    book: "hobbit",
    since: "2026-11-10",
    progress: [["2026-11-14", { page: 95 }]],
  },
  {
    member: "lea",
    book: "persepolis",
    since: "2026-11-09",
    progress: [["2026-11-13", { page: 64 }]],
  },
  {
    member: "lucia",
    book: "solitude",
    since: "2026-11-03",
    progress: [["2026-11-12", { page: 178 }]],
  },
  {
    member: "giulia",
    book: "crime",
    since: "2026-10-25",
    progress: [["2026-11-15", { page: 302 }]],
  },
  {
    member: "sanne",
    book: "hitchhiker",
    since: "2026-11-12",
    progress: [["2026-11-14", { page: 57 }]],
  },
  {
    member: "mara",
    book: aesop,
    since: "2026-11-02",
    progress: [
      ["2026-11-03", { listened: 0.14 }],
      ["2026-11-07", { listened: 0.27 }],
      ["2026-11-11", { listened: 0.38 }],
      ["2026-11-15", { listened: 0.52 }],
    ],
  },
];

export const wanted: { member: Member; book: string }[] = [
  { member: "mara", book: "solitude" },
  { member: "mara", book: "faber" },
  { member: "mara", book: "unendliche" },
  { member: "ben", book: "kite" },
  { member: "theo", book: "dune" },
  { member: "theo", book: "1984" },
  { member: "lea", book: "sapiens" },
  { member: "lucia", book: "hobbit" },
  { member: "giulia", book: "thrones" },
  { member: "sanne", book: "gatsby" },
];

export const abandoned: { member: Member; book: string; on: string }[] = [
  { member: "mara", book: "davinci", on: "2026-02-02" },
];

/** Copies lent out: the book, who has it, since when and until when. */
export const lent: { book: string; to: string; on: string; due: string }[] = [
  { book: "martian", to: "Jonas", on: "2026-10-18", due: "2026-12-01" },
  // Overdue, so the Loans page shows one.
  { book: "schwarm", to: "Lena", on: "2026-09-03", due: "2026-11-01" },
];

export const borrowedFrom = {
  name: "Aylin",
  on: "2026-10-28",
  due: "2026-12-15",
};

/** E-books of the demo instance: files in `apps/server/demo`. */
export const ebooks: {
  file: string;
  genre: string;
  /** Replaces the title the EPUB carries. */
  title?: string;
  copy?: Place;
}[] = [
  {
    file: "jane-austen_pride-and-prejudice.epub",
    genre: "classic",
    copy: "study",
  },
  {
    file: "arthur-conan-doyle_the-adventures-of-sherlock-holmes.epub",
    genre: "classic",
  },
  {
    file: "charles-dickens_a-christmas-carol.epub",
    genre: "classic",
    title: "A Christmas Carol",
  },
  { file: "franz-kafka_die-verwandlung.epub", genre: "classic", copy: "study" },
  { file: "theodor-fontane_effi-briest.epub", genre: "classic" },
];

/** Audiobooks of the demo instance: files or folders in `apps/server/demo`. */
export const audiobooks: {
  source: string;
  genre: string;
  language: "en" | "de";
  /** A WebVTT file beside the source, named like it. */
  transcript?: string;
  title?: string;
  authors?: string[];
  publishedYear?: number;
  description?: string;
}[] = [
  {
    source: aesop,
    genre: "classic",
    language: "en",
    transcript: "aesop_aesops-fables.vtt",
  },
  {
    source: fairyTales,
    genre: "classic",
    language: "en",
  },
];
