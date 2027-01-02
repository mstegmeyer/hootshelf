const today = {
  title: "Today",
  badge_one: "Today, {{count}} thing needs you",
  badge_other: "Today, {{count}} things need you",
  offline: "Your server is out of reach. What you do is saved on this phone.",
  waiting_one:
    "{{count}} change waits on this phone. It goes out when you are home.",
  waiting_other:
    "{{count}} changes wait on this phone. They go out when you are home.",
  pagesToGo_one: "{{value}} page to go",
  pagesToGo_other: "{{value}} pages to go",
  timeToGo: "{{time}} to go",
  listen: "Listen",
  read: "Read",
  logPages: "Log pages",
  finished: "I finished it",
  books: "Books you are reading",
  position: "{{title}}, {{at}} of {{count}}",
  count: "{{at}} of {{count}}",
  none: {
    title: "No book is open",
    text: "Pick the next one from what you want to read.",
    choose: "Choose a book",
    add: "Add a book",
  },
  needs: {
    late_one: "{{count}} day late",
    late_other: "{{count}} days late",
    remind: "Remind {{name}}",
    nothing: "Nothing. Everything lent out is still in time.",
    changed:
      "Somebody else has changed this loan meanwhile, so nothing was undone.",
    title: "Needs you",
    stillHas: "{{name}} still has {{title}}",
    youStillHave: "You still have {{name}}’s {{title}}",
    lentOn: "Lent on {{since}}, due {{due}}",
    borrowedOn: "Borrowed on {{since}}, due {{due}}",
    moreTime: "More time",
    hasMore: "{{name}} has more time",
    youHaveMore: "You have more time",
    dueBack: "{{title}} is due back on {{date}}",
    oneWeek: "One more week",
    oneMonth: "One more month",
    notLater: "Choose a day from {{date}} on.",
    activity_one: "{{count}} thing to look at",
    activity_other: "{{count}} things to look at",
  },
  pace: {
    plain: "You finish around {{date}}.",
    pages_one: "At your {{value}} page a day you finish around {{date}}.",
    pages_other: "At your {{value}} pages a day you finish around {{date}}.",
    time: "At your {{time}} a day you finish around {{date}}.",
  },
  addReading: "Add a book you are reading",
  show: "Show {{title}}",
  more_one: "{{count}} more book you are reading",
  more_other: "{{count}} more books you are reading",
  start: "Start",
  newBooks: "New on the shelves",
  lately: "Lately",
  home: {
    title: "What the others are reading",
    everyone: "Everyone",
  },
  goal: {
    pagesLeft_one: "{{value}} page to your goal",
    pagesLeft_other: "{{value}} pages to your goal",
    booksLeft_one: "{{value}} book to your goal",
    booksLeft_other: "{{value}} books to your goal",
    read: "You have read {{current}} of {{target}}.",
    lastDay: "The year ends tonight.",
    reached: "You reached your goal",
    pagesOver:
      "{{value}} pages this year, {{over}} more than you set out to read.",
    booksOver:
      "{{value}} books this year, {{over}} more than you set out to read.",
    pagesEven: "{{value}} pages this year, just what you set out to read.",
    booksEven: "{{value}} books this year, just what you set out to read.",
  },
  house: {
    finished: "{{name}} finished {{title}} {{when}}",
    started: "{{name}} started {{title}} {{when}}",
    abandoned: "{{name}} gave up {{title}} {{when}}",
    added: "{{name}} added {{title}} {{when}}",
    addedMany: "{{name}} added {{count}} books {{when}}",
    onWeekday: "on {{day}}",
    onDate: "on {{day}}",
  },
};

export default today;

declare module "../types.ts" {
  interface Namespaces {
    today: typeof today;
  }
}
