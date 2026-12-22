import { defineConfig, type RolldownOptions } from "rolldown";

// Production bundles: everything except the native modules (SQLite, sharp) is inlined,
// so the runtime image needs no dev or peer dependencies. The worker thread for EPUBs and
// the reset-password command are files of their own beside the server's.
const bundle = (input: string, file: string): RolldownOptions => ({
  input,
  platform: "node",
  external: ["better-sqlite3", "sharp"],
  output: { file, format: "esm", codeSplitting: false },
});

export default defineConfig([
  bundle("src/main.ts", "dist/main.js"),
  bundle("src/features/books/epub-worker.ts", "dist/epub-worker.js"),
  bundle("src/reset-password.ts", "dist/reset-password.js"),
]);
