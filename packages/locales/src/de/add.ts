import type { Translation } from "../types.ts";

const add = {
  where: {
    here: "Deins, in {{place}}",
    noPlace: "Deins, ohne Ort",
    lent: "Deins, {{person}} hat es",
    ebook: "Deins, als E-Book",
    audiobook: "Deins, als Hörbuch",
    borrowed: "Von {{person}} geliehen",
  },
} satisfies Translation<"add">;

export default add;
