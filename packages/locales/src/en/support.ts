const support = {
  menu: "Support Hootshelf",
  title: "Support Hootshelf",
  intro:
    "Hootshelf is free. If it is useful to you, a tip helps pay for its development and the app stores' fees.",
  tipSmall: "Small tip",
  tipMedium: "Medium tip",
  tipLarge: "Large tip",
  thanks: "Thank you for your support!",
  unavailable: "Tips cannot be loaded right now.",
  failed: "The tip did not go through.",
};

export default support;

declare module "../types.ts" {
  interface Namespaces {
    support: typeof support;
  }
}
