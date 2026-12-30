import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createApp } from "../app.ts";
import type { Deps } from "../deps.ts";

export const SNAPSHOT_PATH = resolve(import.meta.dirname, "../../openapi.json");
export const SNAPSHOT_VERSION = "1.0";

/** Recursively sorts object keys in code-point order for stable diffs. */
export function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeys);
  }
  if (value !== null && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    const keys = Object.keys(value as Record<string, unknown>).sort((a, b) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    for (const key of keys) {
      sorted[key] = sortKeys((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

/** Normalizes an OpenAPI document for deterministic snapshotting. */
export function normalizeOpenApiDocument(
  doc: Record<string, unknown>,
): Record<string, unknown> {
  const info =
    doc.info && typeof doc.info === "object"
      ? { ...(doc.info as Record<string, unknown>), version: SNAPSHOT_VERSION }
      : { version: SNAPSHOT_VERSION };
  return sortKeys({ ...doc, info }) as Record<string, unknown>;
}

/** Generates the current normalized OpenAPI document from the server app. */
export async function generateOpenApiDocument(): Promise<
  Record<string, unknown>
> {
  const app = createApp({
    config: { production: false, trustedOrigins: [] as string[] },
  } as Deps);
  const res = await app.request("/api/v1/openapi.json");
  if (res.status !== 200) {
    throw new Error(
      `GET /api/v1/openapi.json failed with status ${res.status}`,
    );
  }
  const raw = (await res.json()) as Record<string, unknown>;
  return normalizeOpenApiDocument(raw);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const doc = await generateOpenApiDocument();
  writeFileSync(SNAPSHOT_PATH, `${JSON.stringify(doc, null, 2)}\n`);
  console.log(`Wrote OpenAPI snapshot to ${SNAPSHOT_PATH}`);
}
