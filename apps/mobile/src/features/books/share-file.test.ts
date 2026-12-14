import { describe, expect, test, vi } from "vitest";
import { canShareFile, resolveShareUri } from "./share-file.ts";

describe("sharing an e-book file", () => {
  test("allows sharing offline when the file is already downloaded", () => {
    expect(
      canShareFile({ reachable: false, downloaded: true, pending: false }),
    ).toBe(true);
    expect(
      canShareFile({ reachable: false, downloaded: false, pending: false }),
    ).toBe(false);
    expect(
      canShareFile({ reachable: true, downloaded: false, pending: false }),
    ).toBe(true);
    expect(
      canShareFile({ reachable: true, downloaded: true, pending: true }),
    ).toBe(false);
  });

  test("uses the local downloaded file URI without downloading from the server", async () => {
    const download = vi.fn(async () => "file:///cache/downloads/book.epub");
    const uri = await resolveShareUri("f1", {
      localUri: () => "file:///documents/downloads/f1.epub",
      download,
    });
    expect(uri).toBe("file:///documents/downloads/f1.epub");
    expect(download).not.toHaveBeenCalled();
  });

  test("falls back to downloading when the file is not on disk", async () => {
    const download = vi.fn(async () => "file:///cache/downloads/book.epub");
    const uri = await resolveShareUri("f1", {
      localUri: () => null,
      download,
    });
    expect(uri).toBe("file:///cache/downloads/book.epub");
    expect(download).toHaveBeenCalledWith("f1");
  });
});
