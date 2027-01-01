const add = {
  where: {
    here: "Yours, on {{place}}",
    noPlace: "Yours, without a place",
    lent: "Yours, {{person}} has it",
    ebook: "Yours, as an e-book",
    audiobook: "Yours, as an audiobook",
    borrowed: "Borrowed from {{person}}",
  },
};

export default add;

declare module "../types.ts" {
  interface Namespaces {
    add: typeof add;
  }
}
