import { defineConfig, type RolldownOptions } from "rolldown";

// Production bundles: everything except the native modules (SQLite, sharp) is inlined,
// so the runtime image needs no dev or peer dependencies. The worker threads for EPUBs and
// for the line search and the reset-password command are files of their own beside the
// server's.
//
// Node keeps a module's source text in memory, at two bytes a character as soon as one
// of them is not ASCII. So the bundles are ASCII only: strings are escaped, and the
// JSDoc comments, which held the rest, are left out.
const bundle = (input: string, file: string): RolldownOptions => ({
  input,
  platform: "node",
  external: ["better-sqlite3", "sharp"],
  output: {
    file,
    format: "esm",
    codeSplitting: false,
    charset: "ascii",
    comments: { jsdoc: false },
  },
});

export default defineConfig([
  bundle("src/main.ts", "dist/main.js"),
  bundle("src/features/books/epub-worker.ts", "dist/epub-worker.js"),
  bundle(
    "src/features/transcripts/line-search-worker.ts",
    "dist/line-search-worker.js",
  ),
  bundle("src/reset-password.ts", "dist/reset-password.js"),
]);
