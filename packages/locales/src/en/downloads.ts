const downloads = {
  download: "Download",
  remove: "Remove download",
  share: "Share…",
  openWith: "Open with…",
  fileMenu: "More for the {{format}} file",
  downloaded: "Downloaded",
  progress: "Downloading… {{percent}}%",
};

export default downloads;

declare module "../types.ts" {
  interface Namespaces {
    downloads: typeof downloads;
  }
}
