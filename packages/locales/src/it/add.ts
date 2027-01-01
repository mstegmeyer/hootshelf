import type { Translation } from "../types.ts";

const add = {
  where: {
    here: "Tuo, in {{place}}",
    noPlace: "Tuo, senza luogo",
    lent: "Tuo, ce l’ha {{person}}",
    ebook: "Tuo, come e-book",
    audiobook: "Tuo, come audiolibro",
    borrowed: "In prestito da {{person}}",
  },
} satisfies Translation<"add">;

export default add;
