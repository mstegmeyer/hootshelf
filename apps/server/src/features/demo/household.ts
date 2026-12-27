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
  description: string;
  series?: { name: string; position: number };
  /** The day it was added, `libraryStarted` when it has none. */
  added?: string;
};

/** The day the household's first books were added. */
export const libraryStarted = "2025-07-26";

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
    description:
      "Jean-Baptiste Grenouille hat selbst keinen Geruch, aber die feinste Nase im Paris des 18. Jahrhunderts. Für den vollkommenen Duft geht er über Leichen.",
  },
  {
    key: "crime",
    isbn: "9780679734505",
    title: "Crime and Punishment",
    authors: ["Fyodor Dostoevsky"],
    pages: 564,
    year: 1993,
    language: "en",
    genre: "classic",
    place: "study",
    format: "paperback",
    description:
      "A penniless student in St Petersburg talks himself into a murder. The punishment starts long before anybody accuses him.",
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
    description:
      "Wale greifen Boote an, Muscheln legen Schiffe lahm, und am Meeresgrund gerät etwas in Bewegung. Eine Gruppe von Forschern sucht nach dem, was dahintersteckt.",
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
    description:
      "On his eleventh birthday, an orphan who sleeps in a cupboard learns that he is a wizard, and that a school is waiting for him.",
    series: { name: "Harry Potter", position: 1 },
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
    description:
      "A murder in the Louvre leaves a trail of codes, and a professor of symbols has one night to follow it through Paris.",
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
    description:
      "Ein Ingenieur, der nur an Zahlen glaubt, gerät durch eine Kette von Zufällen in eine Geschichte, die sich nicht ausrechnen lässt.",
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
    description:
      "Seven generations of the Buendía family in the town of Macondo, where ghosts sit at the table and it once rains for almost five years.",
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
    description:
      "Bastian stiehlt ein Buch und liest sich auf dem Dachboden der Schule in ein Reich hinein, das ohne ihn verschwindet.",
    added: "2026-10-10",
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
    description:
      "Bilbo Baggins likes his armchair and regular meals. Then thirteen dwarves and a wizard come to tea, and there is a dragon to be robbed.",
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
    description:
      "Der fünfzehnjährige Michael liest einer älteren Frau vor. Jahre später sieht er sie wieder, auf der Anklagebank.",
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
    description:
      "Winston Smith rewrites old newspapers for a state that watches everybody. Then he starts a diary.",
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
    description:
      "Left behind on Mars with a few potatoes and a lot of duct tape, an astronaut works out how to stay alive until somebody can fetch him.",
    added: "2026-02-21",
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
    description:
      "Zwei Außenseiter, ein geklauter Lada und kein Plan: Maik und Tschick fahren in den Sommerferien einfach los, Richtung Walachei.",
    added: "2026-03-14",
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
    description:
      "How one unremarkable ape came to run the planet, from the first campfires to the laboratory, told in big steps.",
    added: "2026-04-11",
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
    description:
      "Every weekend the whole of Long Island comes to Jay Gatsby's parties. He gives them for one guest only.",
  },
  {
    key: "watchmen",
    isbn: "9781779501127",
    title: "Watchmen",
    authors: ["Alan Moore", "Dave Gibbons"],
    pages: 414,
    year: 2019,
    language: "en",
    genre: "comic",
    place: "windowSill",
    format: "paperback",
    description:
      "Somebody is killing retired superheroes. The few who are left have to ask what they were good for in the first place.",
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
    description:
      "Noble families scheme for one throne while winter, and something worse, gathers in the north.",
    series: { name: "A Song of Ice and Fire", position: 1 },
    added: "2026-07-04",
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
    description:
      "Growing up in Tehran during the revolution and the war, drawn in black and white by the girl who lived through it.",
    added: "2026-08-08",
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
    description:
      "Two boys fly kites in Kabul until one of them looks away at the wrong moment. Twenty-six years later he goes back.",
    added: "2026-08-29",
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
    description:
      "Humboldt klettert auf jeden Berg, Gauß bleibt lieber zu Hause. Beide vermessen die Welt, und am Ende treffen sie sich in Berlin.",
    added: "2026-09-19",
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
    description:
      "In a small town in Alabama, a lawyer defends a Black man against a false charge. His daughter tells what she saw.",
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
    description:
      "The Earth is demolished to make way for a bypass. Arthur Dent escapes with a towel, a friend and a very calm guidebook.",
    series: { name: "The Hitchhiker's Guide to the Galaxy", position: 1 },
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
    description:
      "Four elements decide whether food tastes good. This is a cookbook that explains them first and gives the recipes second.",
    added: "2026-10-28",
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
    series: { name: "Dune", position: 1 },
    added: "2026-01-24",
  },
  {
    key: "messiah",
    isbn: "9780593098233",
    title: "Dune Messiah",
    authors: ["Frank Herbert"],
    pages: 352,
    year: 2019,
    language: "en",
    genre: "science-fiction",
    place: "bigShelf",
    format: "paperback",
    description:
      "Twelve years on the throne have made Paul Atreides a god to his followers. Now those closest to him plan his fall.",
    series: { name: "Dune", position: 2 },
    added: "2026-11-14",
  },
];

type NotOwned = Omit<DemoBook, "place" | "format" | "added">;

export const borrowed: NotOwned = {
  key: "becoming",
  isbn: "9781524763138",
  title: "Becoming",
  authors: ["Michelle Obama"],
  pages: 448,
  year: 2018,
  language: "en",
  genre: "biography",
  description:
    "From the South Side of Chicago to the White House, and what it takes to stay yourself on the way.",
};

export type Member =
  "mara" | "ben" | "theo" | "lea" | "lucia" | "giulia" | "sanne";

/** Books on a wishlist, `takenBy` whoever is going to give it. */
export const wished: (NotOwned & {
  member: Member;
  added: string;
  takenBy?: Member;
})[] = [
  {
    key: "habits",
    isbn: "9780735211292",
    title: "Atomic Habits",
    authors: ["James Clear"],
    pages: 320,
    year: 2018,
    language: "en",
    genre: "guide",
    description:
      "Why small changes last longer than big resolutions, and how to set up a day so that they happen by themselves.",
    member: "mara",
    added: "2026-10-03",
  },
  {
    key: "hailmary",
    isbn: "9780593135204",
    title: "Project Hail Mary",
    authors: ["Andy Weir"],
    pages: 496,
    year: 2021,
    language: "en",
    genre: "science-fiction",
    description:
      "A man wakes up alone on a spaceship and cannot remember why he is there. It turns out that quite a lot depends on it.",
    member: "mara",
    added: "2026-10-12",
  },
  {
    key: "ministry",
    isbn: "9780316300131",
    title: "The Ministry for the Future",
    authors: ["Kim Stanley Robinson"],
    pages: 576,
    year: 2020,
    language: "en",
    genre: "science-fiction",
    description:
      "A new authority in Zurich is to speak for everybody who is not born yet. It has hardly any power and very little time.",
    member: "mara",
    added: "2026-10-22",
  },
  {
    key: "children",
    isbn: "9780316452502",
    title: "Children of Time",
    authors: ["Adrian Tchaikovsky"],
    pages: 640,
    year: 2018,
    language: "en",
    genre: "science-fiction",
    description:
      "The last humans find a green planet. Somebody else has been growing up there for a few thousand years, on eight legs.",
    member: "ben",
    added: "2026-10-19",
    takenBy: "lea",
  },
  {
    key: "krabat",
    isbn: "9783522202275",
    title: "Krabat",
    authors: ["Otfried Preußler"],
    pages: 267,
    year: 2016,
    language: "de",
    genre: "young-adult",
    description:
      "Zwölf Gesellen lernen in einer Mühle das Zaubern, und in jeder Neujahrsnacht zahlt einer von ihnen dafür.",
    member: "theo",
    added: "2026-11-08",
  },
];

/** The e-books' and audiobooks' keys: their sources in `apps/server/demo`. */
export const pride = "jane-austen_pride-and-prejudice.epub";
export const sherlock =
  "arthur-conan-doyle_the-adventures-of-sherlock-holmes.epub";
export const verwandlung = "franz-kafka_die-verwandlung.epub";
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
    book: pride,
    since: "2026-11-01",
    progress: [
      ["2026-11-04", { page: 31 }],
      ["2026-11-12", { page: 79 }],
    ],
  },
  {
    member: "ben",
    book: sherlock,
    since: "2026-11-05",
    progress: [
      ["2026-11-08", { page: 28 }],
      ["2026-11-15", { page: 75 }],
    ],
  },
  {
    member: "theo",
    book: verwandlung,
    since: "2026-11-08",
    progress: [["2026-11-13", { page: 54 }]],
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
  { member: "mara", book: "messiah" },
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
  /** The cover in `apps/server/demo/covers`, in place of the EPUB's own. */
  cover?: string;
  genre: string;
  /** Replaces the title the EPUB carries. */
  title?: string;
  description: string;
  copy?: Place;
  added: string;
}[] = [
  {
    file: "theodor-fontane_effi-briest.epub",
    cover: "effi-briest.jpg",
    genre: "classic",
    description:
      "Mit siebzehn wird Effi an einen Mann verheiratet, der einmal ihre Mutter wollte. An der Ostsee ist es einsam, und dann kommt Major Crampas.",
    added: "2026-09-26",
  },
  {
    file: sherlock,
    genre: "classic",
    description:
      "Twelve cases from Baker Street, among them the red-headed league, the speckled band, and the one person who got the better of Holmes.",
    added: "2026-10-17",
  },
  {
    file: pride,
    cover: "pride-and-prejudice.jpg",
    genre: "classic",
    description:
      "Elizabeth Bennet has made up her mind about Mr. Darcy, and he about her. Both are wrong, and it takes them a whole book to admit it.",
    copy: "study",
    added: "2026-10-31",
  },
  {
    file: verwandlung,
    cover: "die-verwandlung.jpg",
    genre: "classic",
    description:
      "Gregor Samsa wacht eines Morgens als Käfer auf. Seine größte Sorge ist, dass er den Zug zur Arbeit verpasst.",
    copy: "study",
    added: "2026-11-07",
  },
  {
    file: "charles-dickens_a-christmas-carol.epub",
    cover: "a-christmas-carol.jpg",
    genre: "classic",
    title: "A Christmas Carol",
    description:
      "One Christmas Eve, three spirits and a dead business partner try to talk some warmth into the coldest man in London.",
    added: "2026-11-12",
  },
];

/** Audiobooks of the demo instance: files or folders in `apps/server/demo`. */
export const audiobooks: {
  source: string;
  /** The cover in `apps/server/demo/covers`, in place of the recording's own. */
  cover?: string;
  genre: string;
  language: "en" | "de";
  narrators: string[];
  /** A WebVTT file beside the source, named like it. */
  transcript?: string;
  title?: string;
  authors?: string[];
  publishedYear?: number;
  description: string;
  added: string;
}[] = [
  {
    source: fairyTales,
    cover: "fairy-tales-and-stories.jpg",
    genre: "classic",
    language: "en",
    narrators: ["Faith Pak", "Tinflab"],
    description:
      "Three short tales: a flower in too much of a hurry, a pin that brings luck, and a princess who sleeps badly.",
    added: "2026-07-25",
  },
  {
    source: aesop,
    genre: "classic",
    language: "en",
    narrators: [
      "Alex Buie",
      "Alan Davis Drake",
      "Annie Coleman Rothenberg",
      "Brennan Holtzclaw",
      "JemmaBlythe",
    ],
    transcript: "aesop_aesops-fables.vtt",
    description:
      "Nine fables about hawks, goats and fortune, each over in a minute or two and each with something to think about.",
    added: "2026-11-01",
  },
];
