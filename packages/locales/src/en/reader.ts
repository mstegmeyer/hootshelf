const reader = {
  close: "Close",
  contents: "Contents",
  cannotOpen: "This e-book cannot be opened on this device.",
  percent: "{{percent}}%",
  pageOf: "{{page}} of {{count}}",
  pagesOf: "{{first}}–{{last}} of {{count}}",
  pageLine: "Page {{page}} of {{count}}",
  pagesLeft_one: "{{count}} page left in chapter",
  pagesLeft_other: "{{count}} pages left in chapter",
  leftInChapter_one: "{{count}} left in chapter",
  leftInChapter_other: "{{count}} left in chapter",
  backToPage: "Back to page {{page}}",
  backToPercent: "Back to {{percent}}%",
  position: "Position in the book",
};

export default reader;

declare module "../types.ts" {
  interface Namespaces {
    reader: typeof reader;
  }
}
