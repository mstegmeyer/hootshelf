const finish = {
  title: "You finished {{title}}",
  pages_one: "{{count}} page",
  pages_other: "{{count}} pages",
  pagesSince_one: "{{count}} page since {{date}}",
  pagesSince_other: "{{count}} pages since {{date}}",
  timeSince: "{{length}} since {{date}}",
  noRating: "No stars yet",
  note: "A note about it. Everyone at home can read it.",
  saved: "Saved",
  finishedToday: "Finished today",
  finishedYesterday: "Finished yesterday",
  finishedOn: "Finished {{date}}",
  dayUnknown: "Day not known",
  inYear_one: "{{count}} book in {{year}}",
  inYear_other: "{{count}} books in {{year}}",
  goalLeft_one: "{{count}} more to your goal of {{goal}}.",
  goalLeft_other: "{{count}} more to your goal of {{goal}}.",
  goalOver_one: "One more than you planned.",
  goalOver_other: "{{count}} more than you planned.",
  goalReached: "You reached your goal.",
  next: "What comes next?",
  onPlace: "On {{place}}",
  atHome: "At home",
  done: "Done",
  doneAndStart: "Done, and start {{title}}",
  noteNotSaved: "Your note on {{title}} was not saved.",
  openAgain: "Open again",
  saveFailed: "Your change to “{{title}}” was not saved. {{reason}}",
  openFailed: "“{{title}}” could not be opened. {{reason}}",
  startFailed: "“{{title}}” was not started. {{reason}}",
};

export default finish;

declare module "../types.ts" {
  interface Namespaces {
    finish: typeof finish;
  }
}
