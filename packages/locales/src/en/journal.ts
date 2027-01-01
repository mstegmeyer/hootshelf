const journal = {
  title: "Your {{year}}",
  titleOf: "{{name}}’s {{year}}",
  titleHousehold: "The household’s {{year}}",
  chooseYear: "Choose a year",
  earlier: "Earlier",
  everyone: "Everyone at home",
  kinds: {
    all: "All",
    print: "Print",
    ebook: "E-books",
    audiobook: "Audiobooks",
  },
  // The sentence under the title.
  lede: {
    // Who, with the verb that helps the one in the sentence where a language has
    // such a verb: “Du hast … gelesen”.
    you: "You",
    member: "{{name}}",
    household: "Together, you",
    // What fills {{books}}, joined as “a, b and c”. `others` are the ones without
    // a type beside ones that have one.
    print_one: "{{value}} printed book",
    print_other: "{{value}} printed books",
    ebook_one: "{{value}} e-book",
    ebook_other: "{{value}} e-books",
    unknown_one: "{{value}} book",
    unknown_other: "{{value}} books",
    others_one: "{{value}} other book",
    others_other: "{{value}} other books",
    // What fills {{audiobooks}}: how many were finished, or none of them.
    audiobook_one: "{{value}} audiobook",
    audiobook_other: "{{value}} audiobooks",
    someAudiobooks: "audiobooks",
    pages_one: "{{value}} page",
    pages_other: "{{value}} pages",
    hours_one: "{{value}} hour",
    hours_other: "{{value}} hours",
    minutes_one: "{{value}} minute",
    minutes_other: "{{value}} minutes",
    read: "{{who}} read {{books}}.",
    readPages: "{{who}} read {{books}}, {{pages}} in all.",
    heard: "{{who}} listened to {{audiobooks}}.",
    heardTime: "{{who}} listened to {{audiobooks}} for {{time}}.",
    readHeard: "{{who}} read {{books}} and listened to {{audiobooks}}.",
    readHeardTime:
      "{{who}} read {{books}} and listened to {{audiobooks}} for {{time}}.",
    readPagesHeard:
      "{{who}} read {{books}}, {{pages}} in all, and listened to {{audiobooks}}.",
    readPagesHeardTime:
      "{{who}} read {{books}}, {{pages}} in all, and listened to {{audiobooks}} for {{time}}.",
    bestMonth: "Most pages were in {{month}}.",
    bestMonthBook: "Most pages were in {{month}}, most of them in “{{title}}”.",
  },
  shelf: {
    rated_one: "{{count}} star",
    rated_other: "{{count}} stars",
    undated_one: "{{count}} book without a date",
    undated_other: "{{count}} books without a date",
    asList: "Show as a list",
    asShelf: "Show as a shelf",
    listened: "{{length}} listened",
    emptyYet: "Nothing finished yet in {{year}}.",
    emptyYours:
      "Nothing finished yet in {{year}}. The first book you finish stands here.",
    emptyPast: "Nothing finished in {{year}}.",
  },
};

export default journal;

declare module "../types.ts" {
  interface Namespaces {
    journal: typeof journal;
  }
}
