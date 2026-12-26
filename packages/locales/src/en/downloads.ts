const downloads = {
  download: "Download",
  remove: "Remove from this device",
  share: "Share…",
  openWith: "Open with…",
  fileMenu: "More for the {{format}} file",
  downloaded: "Downloaded",
  notDownloaded: "Not on this device",
  downloadLabel: "Download the {{format}} file",
  notification: "Downloading “{{title}}”",
  notificationUntitled: "Downloading a book",
  progress: "Downloading… {{percent}}%",
  title: "Downloads",
  intro:
    "E-books and audiobooks kept on this device, to read or listen without a connection. The file of each book you are reading downloads by itself.",
  mobileData: "Download on mobile data",
  mobileDataHint:
    "Otherwise books you are reading download only on Wi‑Fi. Downloads you start yourself use any connection, and so does listening to an audiobook that is not on this device.",
  files: "On this device",
  empty: "No e-books or audiobooks are downloaded to this device.",
  total: "{{size}} in all",
  removeOne: "Remove",
  removeOneLabel: "Remove the download of {{title}}",
  removeAll: "Remove all",
  removeAllTitle: "Remove all downloads?",
  removeAllText:
    "The files are deleted from this device and stay in the library. Books you are reading are not downloaded again by themselves.",
  removeAllSubmit: "Remove downloads",
};

export default downloads;

declare module "../types.ts" {
  interface Namespaces {
    downloads: typeof downloads;
  }
}
