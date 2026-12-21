// The home-screen widget. `name`, `wideName`, `description`, `signedOut` and
// `preview` are also in the native projects (modules/home-widget/plugin.ts),
// since the system shows them before the app has run.
const widget = {
  name: "Reading now",
  wideName: "Reading now, wide",
  description: "The books you are reading or listening to.",
  signedOut: "Sign in to Hootshelf to see what you are reading.",
  empty: "Nothing on the go. Start a book in Hootshelf.",
  pageOf: "Page {{page}} of {{total}}",
  page: "Page {{page}}",
  left: "{{time}} left",
  // Sample content of the Android widget picker's preview.
  preview: {
    title: "Your book",
    reading: "Page 96 of 240",
    listening: "2 h 10 min left",
  },
  notStarted: "Not started yet",
};

export default widget;

declare module "../types.ts" {
  interface Namespaces {
    widget: typeof widget;
  }
}
