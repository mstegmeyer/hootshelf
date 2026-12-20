const shortcuts = {
  scan: "Scan a book",
  continueListening: "Continue listening",
  continueReading: "Continue reading",
};

export default shortcuts;

declare module "../types.ts" {
  interface Namespaces {
    shortcuts: typeof shortcuts;
  }
}
