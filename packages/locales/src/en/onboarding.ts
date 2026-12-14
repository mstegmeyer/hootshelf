const onboarding = {
  title: "Get started",
  intro: "A few steps make the library useful for the whole household.",
  hide: "Hide",
  done: "Done",
  steps: {
    people: {
      title: "Add the people you live with",
      text: "Everyone gets their own sign-in, reading list and statistics.",
    },
    places: {
      title: "Create your rooms and shelves",
      text: "So that everyone can find where a book stands.",
    },
    books: {
      title: "Add your first books",
      text: "Type an ISBN or search by title.",
    },
    phone: {
      title: "Get the phone app to scan barcodes",
      text: "The fastest way to add a whole shelf.",
    },
  },
};

export default onboarding;

declare module "../types.ts" {
  interface Namespaces {
    onboarding: typeof onboarding;
  }
}
