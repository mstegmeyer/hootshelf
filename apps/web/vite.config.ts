import { randomBytes } from "node:crypto";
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

/**
 * The reader shows an EPUB as pages of the app's own origin, and only this
 * policy keeps a book's scripts from running there: `securityHeaders` and
 * `transcriberPolicy` in `apps/server/src/app.ts`, sent in `pnpm dev` too. The
 * nonce lets Vite's own inline script run; `wasm-unsafe-eval` is for the
 * transcriber's worker.
 */
const contentSecurityPolicy: Plugin = {
  name: "content-security-policy",
  apply: "serve",
  config() {
    const nonce = randomBytes(16).toString("base64");
    return {
      html: { cspNonce: nonce },
      server: {
        headers: {
          "content-security-policy": `script-src 'self' 'nonce-${nonce}' 'wasm-unsafe-eval'; frame-src blob:; object-src blob:; base-uri 'none'`,
        },
      },
    };
  },
};

export default defineConfig({
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    gzipAssets,
    contentSecurityPolicy,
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
