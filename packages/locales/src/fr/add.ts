import type { Translation } from "../types.ts";

const add = {
  where: {
    here: "À vous, sur {{place}}",
    noPlace: "À vous, sans lieu",
    lent: "À vous, chez {{person}}",
    ebook: "À vous, en livre numérique",
    audiobook: "À vous, en livre audio",
    borrowed: "Emprunté à {{person}}",
  },
} satisfies Translation<"add">;

export default add;
