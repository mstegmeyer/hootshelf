import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: [
      "src/data/**/*.test.ts",
      "modules/home-widget/plugin.test.ts",
      "plugins/**/*.test.ts",
      "src/features/books/book-details.test.ts",
      "src/features/books/share-file.test.ts",
      "src/features/connect/server.test.ts",
      "src/features/demo/demo.test.ts",
      "src/features/downloads/downloads.test.ts",
      "src/features/downloads/outcome.test.ts",
      "src/features/library/grid-book-text.test.ts",
      "src/features/library/library-query.test.ts",
      "src/features/locations/location-handover.test.ts",
      "src/features/locations/targets.test.ts",
      "src/features/player/player-engine.test.ts",
      "src/features/player/player-session.test.ts",
      "src/features/shell/announce.test.ts",
      "src/features/shell/layout.test.ts",
      "src/features/reader/footer-bottom.test.ts",
      "src/features/reader/anchor.test.ts",
      "src/features/reader/moves.test.ts",
      "src/features/reader/search-store.test.ts",
      "src/features/shell/slider-math.test.ts",
      "src/features/reader/viewport.test.ts",
      "src/features/reading/progress-form.test.ts",
      "src/theme.test.ts",
    ],
    environment: "node",
  },
});
