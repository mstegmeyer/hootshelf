import { expect, test, vi } from "vitest";
import { exportMarks } from "./export-marks.ts";

const { written, shared } = vi.hoisted(() => ({
  written: Promise.withResolvers<void>(),
  shared: vi.fn(async () => {}),
}));

vi.mock("expo-file-system", () => ({
  Paths: { cache: "file:///cache" },
  Directory: class {
    exists = false;
    create() {}
  },
  File: class {
    uri: string;
    constructor(_folder: unknown, name: string) {
      this.uri = `file:///cache/exports/${name}`;
    }
    write = () => written.promise;
  },
}));
vi.mock("../reader/reader-support", () => ({ shareMarkdown: shared }));

test("shares the export only once its file is written", async () => {
  const exported = exportMarks("Dune.md", "# Dune");
  await new Promise(setImmediate);
  expect(shared).not.toHaveBeenCalled();

  written.resolve();
  await exported;
  expect(shared).toHaveBeenCalledExactlyOnceWith(
    "file:///cache/exports/Dune.md",
  );
});
