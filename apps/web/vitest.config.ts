import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    // A zone with summer time and an offset from UTC, so date code that mixes
    // up local and UTC days fails here as it would in a browser.
    env: { TZ: "Europe/Berlin" },
    // Otherwise every stylesheet is empty, also as text.
    css: true,
  },
});
