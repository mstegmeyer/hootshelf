const uploads = {
  progress: "{{percent}}% uploaded",
  file: "File {{number}} of {{count}}",
  cancel: "Cancel",
  continuing: "Continuing an earlier upload.",
  openBook: "Open that book",
  incomplete: "The upload is not complete.",
  beyondEnd:
    "The audiobook is shorter than the listening time already logged. Remove or correct that progress first.",
  ebook: {
    stopped: "The upload stopped. Choose the same file again to continue.",
    unsupported: "Only EPUB and PDF files can be added.",
    unreadable: "This file could not be read. It may be damaged.",
    tooLarge: "This file is too large.",
    duplicate: "This file is already in the library.",
  },
  audiobook: {
    stopped: "The upload stopped. Choose the same files again to continue.",
    unsupported: "Only MP3, M4A and M4B files can be added.",
    unreadable: "A file could not be read. It may be damaged.",
    tooLarge: "A file is too large.",
    duplicate: "This audiobook is already in the library.",
  },
};

export default uploads;

declare module "../types.ts" {
  interface Namespaces {
    uploads: typeof uploads;
  }
}
