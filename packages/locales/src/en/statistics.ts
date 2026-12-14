const statistics = {
  title: "Statistics",
  subtitle: "What {{name}} read in {{year}}",
  subtitleHousehold: "What the household read in {{year}}",
  whose: "Whose reading",
  household: "Household",
  previousYear: "Previous year",
  nextYear: "Next year",
  tiles: {
    booksFinished: "Books finished",
    previousYear: "{{count}} in all of {{year}}",
    pagesRead: "Pages read",
    perDay: "{{value}} a day on average",
    perDayUnderOne: "less than 1 min a day on average",
    pagesPerDayUnderOne: "less than 1 page a day on average",
    pagesPerDay: "Pages a day",
    underOne: "less than 1",
    underOneMinute: "less than 1 min",
    timeListened: "Time listened",
    timePerDay: "Listened a day",
    outside: "From outside the library",
    ofBooks_one: "of {{count}} book",
    ofBooks_other: "of {{count}} books",
    averageRating: "Average rating",
    outOfFive: "out of 5",
  },
  charts: {
    booksPerMonth: "Books finished per month",
    pagesPerMonth: "Pages read per month",
    hoursPerMonth: "Hours listened per month",
    hours: "hours",
    minutesPerMonth: "Minutes listened per month",
    minutes: "minutes",
    books: "Books",
    pages: "Pages",
    month: "Month",
    viewAsTable: "View as table",
    viewAsChart: "View as chart",
    monthBooks_one: "{{month}}: {{count}} book",
    monthBooks_other: "{{month}}: {{count}} books",
  },
  finished: {
    title: "Finished in {{month}}",
    readBy: "Read by {{name}}",
    none: "No books finished in {{month}}.",
  },
  perYear: {
    title: "Books finished per year",
    undated: "No date",
    allTime_one: "All time: {{count}} book.",
    allTime_other: "All time: {{count}} books.",
    untilToday: "{{year}} counts up to today, {{date}}.",
  },
  byGenre: {
    title: "By genre",
    none: "No books finished in {{year}}.",
  },
};

export default statistics;

declare module "../types.ts" {
  interface Namespaces {
    statistics: typeof statistics;
  }
}
