import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/** Writes a `.gz` beside each script and stylesheet, for the server to send. */
const gzipAssets: Plugin = {
  name: "gzip-assets",
  writeBundle({ dir = "" }, bundle) {
    for (const name of Object.keys(bundle)) {
      if (!/\.(js|css)$/.test(name)) continue;
      const file = join(dir, name);
      writeFileSync(`${file}.gz`, gzipSync(readFileSync(file)));
    }
  },
};

export default defineConfig({
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    gzipAssets,
  ],
  worker: {
    format: "es",
    rollupOptions: {
      // A name of its own, so the server can give it its own security policy.
      output: { entryFileNames: "assets/transcriber-[hash].js" },
    },
  },
  server: {
    proxy: {
      // Keeping the Host header lets Better Auth see the dev server's origin.
      "/api": { target: "http://localhost:3000", changeOrigin: false },
      "/kosync": { target: "http://localhost:3000", changeOrigin: false },
      "/mcp": { target: "http://localhost:3000", changeOrigin: false },
    },
  },
});
