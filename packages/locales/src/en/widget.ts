// The home-screen widget. `name`, `description` and `signedOut` are also
// written into the native projects at prebuild (app.config.ts), since the
// system shows them before the app has run.
const widget = {
  name: "Reading now",
  description: "The books you are reading or listening to.",
  signedOut: "Open Hootshelf to see what you are reading.",
  empty: "Nothing on the go. Start a book in Hootshelf.",
  pageOf: "Page {{page}} of {{total}}",
  page: "Page {{page}}",
  left: "{{time}} left",
  notStarted: "Not started yet",
};

export default widget;

declare module "../types.ts" {
  interface Namespaces {
    widget: typeof widget;
  }
}
