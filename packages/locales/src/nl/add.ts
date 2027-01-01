import type { Translation } from "../types.ts";

const add = {
  where: {
    here: "Van jou, op {{place}}",
    noPlace: "Van jou, zonder plek",
    lent: "Van jou, {{person}} heeft het",
    ebook: "Van jou, als e-book",
    audiobook: "Van jou, als luisterboek",
    borrowed: "Geleend van {{person}}",
  },
} satisfies Translation<"add">;

export default add;
