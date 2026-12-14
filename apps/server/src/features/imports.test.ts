import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const featuresDir = dirname(fileURLToPath(import.meta.url));

function featureFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "fixtures") continue;
      found.push(...featureFiles(full));
    } else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) {
      found.push(full);
    }
  }
  return found.sort();
}

/** Extracts relative runtime import/export specifiers, skipping `import type` / `export type`. */
function runtimeRelativeImports(file: string): string[] {
  const source = readFileSync(file, "utf8");
  const imports: string[] = [];
  const pattern =
    /^\s*(?:import|export)\s+(?!type\b)(?:[\s\S]*?\s+from\s+)?["'](\.[^"']+)["']/gm;
  for (const match of source.matchAll(pattern)) {
    const specifier = match[1];
    if (!specifier) continue;
    const target = resolve(dirname(file), specifier);
    if (target.startsWith(`${featuresDir}/`)) imports.push(target);
  }
  return imports;
}

describe("feature module imports", () => {
  it("has no circular runtime imports among server features", () => {
    const files = featureFiles(featuresDir);
    const graph = new Map(
      files.map((file) => [file, runtimeRelativeImports(file)]),
    );

    const state = new Map<string, "visiting" | "done">();
    const stack: string[] = [];
    const cycles: string[] = [];

    const visit = (node: string) => {
      state.set(node, "visiting");
      stack.push(node);
      for (const next of graph.get(node) ?? []) {
        const nextState = state.get(next);
        if (nextState === "visiting") {
          const start = stack.indexOf(next);
          cycles.push(
            [...stack.slice(start), next]
              .map((p) => relative(featuresDir, p))
              .join(" -> "),
          );
        } else if (!nextState && graph.has(next)) {
          visit(next);
        }
      }
      stack.pop();
      state.set(node, "done");
    };

    for (const file of files) {
      if (!state.has(file)) visit(file);
    }

    expect(cycles).toEqual([]);
  });
});
