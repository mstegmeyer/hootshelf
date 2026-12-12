const reader = {
  close: "Close",
  cannotOpen: "This e-book cannot be opened on this device.",
  percent: "{{percent}}%",
};

export default reader;

declare module "../types.ts" {
  interface Namespaces {
    reader: typeof reader;
  }
}
