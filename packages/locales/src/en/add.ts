const add = {
  back: "Back to the results",
  another: "Add another",
  keep: {
    switch: "Keep adding",
    next: "Next one: title or ISBN",
    tray: "Added just now",
    adding: "Adding…",
  },
  where: {
    here: "Yours, on {{place}}",
    noPlace: "Yours, without a place",
    lent: "Yours, {{person}} has it",
    ebook: "Yours, as an e-book",
    audiobook: "Yours, as an audiobook",
    borrowed: "Borrowed from {{person}}",
  },
  edition: {
    ask: "Which one is in your hand?",
    mine: "You have this one",
    other: "It is another book",
    choose: "First choose the one you have.",
    pages_one: "{{count}} page",
    pages_other: "{{count}} pages",
  },
  whose: {
    ours_one: "It is ours",
    ours_other: "Ours",
    more: "One more copy",
    wishlist: "Wishlist",
    is_one: "This book is",
    is_other: "These books are",
    where_one: "Where does it go?",
    where_other: "Where do they go?",
    without: "Without a place",
    elsewhere: "Another place",
    who_one: "Who does it belong to?",
    who_other: "Who do they belong to?",
    wishHint:
      "It goes on your wishlist, which others can see if you share it. It does not count as yours.",
  },
  more: {
    title: "More",
    reading: "I am reading it",
    series: "Series",
    position: "Number in the series",
  },
  byHand: {
    noTitle: "Give the book a title first.",
  },
  file: {
    goesWithChosen: "{{name}} goes with the book you choose",
    leftOut_one:
      "Only e-books and audio files can be added. {{names}} was left out.",
    leftOut_other:
      "Only e-books and audio files can be added. {{names}} were left out.",
    next: "Next: {{name}}",
    nextMore_one: "Next: {{name}}, {{count}} more",
    nextMore_other: "Next: {{name}}, {{count}} more",
    folderHint: "For a whole folder, look under Settings, Files.",
    goesWith: "{{name}} goes with {{title}}",
    dropped: "{{name}} was not added",
  },
  button: {
    place: "Add to {{place}}",
    library: "Add to your library",
    borrowed: "Add as borrowed from {{person}}",
    borrowedNobody: "Add as borrowed",
    wish: "Put on my wishlist",
  },
  done: {
    place: "On {{place}}",
    library: "In your library",
    borrowed: "Borrowed",
    wish: "On your wishlist",
    kept: "Kept for later",
  },
  added: {
    place: "{{title}} is on {{place}}",
    library: "{{title}} is in your library",
    borrowed: "{{title}} is borrowed from {{person}}",
    wish: "{{title}} is on your wishlist",
    noStatus: "{{message}}. It is not marked as being read.",
  },
};

export default add;

declare module "../types.ts" {
  interface Namespaces {
    add: typeof add;
  }
}
