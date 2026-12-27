const thirdParty = {
  intro: "Software by others that is part of Hootshelf, with its licences.",
  web: "Web app",
  server: "Server",
  models: "Speech models",
  modelsIntro: "Your browser downloads one when you transcribe an audiobook.",
  notOpenSource: "Not open source",
  website: "Website",
  terms: "Terms of use",
};

export default thirdParty;

declare module "../types.ts" {
  interface Namespaces {
    "third-party": typeof thirdParty;
  }
}
