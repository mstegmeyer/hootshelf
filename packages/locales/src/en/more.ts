const more = {
  privacyPolicy: {
    title: "Privacy policy",
    url: "https://hootshelf.com/privacy/",
  },
};

export default more;

declare module "../types.ts" {
  interface Namespaces {
    more: typeof more;
  }
}
