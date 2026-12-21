const exportStrings = {
  title: "Export as CSV",
  description:
    "Download the household catalogue or your own reading history as UTF-8 CSV files for any spreadsheet.",
  library: {
    download: "Library CSV",
  },
  reading: {
    download: "Reading history CSV",
  },
};

export default exportStrings;

declare module "../types.ts" {
  interface Namespaces {
    export: typeof exportStrings;
  }
}
