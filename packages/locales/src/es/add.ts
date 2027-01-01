import type { Translation } from "../types.ts";

const add = {
  where: {
    here: "Tuyo, en {{place}}",
    noPlace: "Tuyo, sin lugar",
    lent: "Tuyo, lo tiene {{person}}",
    ebook: "Tuyo, como libro electrónico",
    audiobook: "Tuyo, como audiolibro",
    borrowed: "Prestado por {{person}}",
  },
} satisfies Translation<"add">;

export default add;
