import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: [
      "src/data/**/*.test.ts",
      "src/features/demo/demo.test.ts",
      "src/features/shell/layout.test.ts",
      "src/features/reader/moves.test.ts",
      "src/features/reader/search-store.test.ts",
    ],
    environment: "node",
  },
});
