import type { Translation } from "../types.ts";

export default {
  running: {
    transcript: "Transcript wordt gemaakt",
    import: "Import loopt",
    upload: "Wordt geüpload",
  },
  done: {
    transcript: "Transcript is klaar",
    import: "Import is klaar",
    upload: "Upload is klaar",
  },
  failed: {
    transcript: "Transcript afgebroken",
    import: "Import afgebroken",
    upload: "Upload afgebroken",
  },
  open: "Openen",
  more_one: "nog {{formatted}}",
  more_other: "nog {{formatted}}",
  ebooks_one: "{{formatted}} e-book",
  ebooks_other: "{{formatted}} e-books",
  audiobooks_one: "{{formatted}} luisterboek",
  audiobooks_other: "{{formatted}} luisterboeken",
} satisfies Translation<"activity">;
