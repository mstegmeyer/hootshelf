import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import {
  generateOpenApiDocument,
  SNAPSHOT_PATH,
  SNAPSHOT_VERSION,
} from "./openapi-snapshot.ts";

it("matches the committed OpenAPI snapshot", async () => {
  const committed = JSON.parse(readFileSync(SNAPSHOT_PATH, "utf8")) as Record<
    string,
    unknown
  >;
  const current = await generateOpenApiDocument();

  expect(
    current,
    "OpenAPI snapshot is out of date. Run `pnpm openapi:snapshot` to update apps/server/openapi.json.",
  ).toEqual(committed);
  expect((committed.info as { version?: string } | undefined)?.version).toBe(
    SNAPSHOT_VERSION,
  );
});
