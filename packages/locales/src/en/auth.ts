const auth = {
  setup: {
    title: "Set up your library",
    intro:
      "Create the administrator account. You can add household members afterwards.",
    submit: "Create account",
    firstBook: "Welcome, {{name}}. What is your first book?",
    later: "Later",
    openLibrary: "Open the library",
  },
  login: {
    title: "Sign in",
    intro: "Sign in to your household library.",
    submit: "Sign in",
    invalid: "The email or password is incorrect.",
    forgot:
      "Forgot your password? Ask the person who manages this library to reset it.",
  },
};

export default auth;

declare module "../types.ts" {
  interface Namespaces {
    auth: typeof auth;
  }
}
