import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { fileNameDigests, partialMd5 } from "./digests.ts";

const md5 = (data: string | Buffer) =>
  createHash("md5").update(data).digest("hex");

const dir = mkdtempSync(join(tmpdir(), "hootshelf-digest-"));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const bytes = Buffer.from(Array.from({ length: 20_000 }, (_, i) => i % 251));

describe("what KOReader calls a file", () => {
  // KOReader frontend/util.lua, util.partialMD5: 1024 bytes at
  // lshift(1024, 2*i) for i = -1..10, until a read starts past the end. In
  // LuaJIT the shift by -2 gives 0.
  it("hashes the samples KOReader hashes", async () => {
    const path = join(dir, "book.epub");
    writeFileSync(path, bytes);
    const samples = [0, 1024, 4096, 16_384].map((at) =>
      bytes.subarray(at, at + 1024),
    );
    expect(await partialMd5(path)).toBe(md5(Buffer.concat(samples)));
  });

  // plugins/kosync.koplugin/main.lua getFileNameDigest, and the name
  // plugins/opds.koplugin/opdsbrowser.lua getFileName gives a download.
  it("names the file as the server does and as KOReader does", () => {
    expect(
      fileNameDigests("Austen, Jane/Emma_ A Novel (2).epub", {
        title: "Emma: A Novel.",
        authors: ["Jane Austen", "R. W. Chapman"],
      }),
    ).toEqual([
      md5("Emma_ A Novel (2).epub"),
      md5("Jane Austen, R. W. Chapman - Emma_ A Novel.epub"),
    ]);
  });
});
