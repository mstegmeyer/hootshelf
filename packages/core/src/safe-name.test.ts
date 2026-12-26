import { describe, expect, it } from "vitest";
import { safeName } from "./safe-name.ts";

describe("file names", () => {
  it("makes names safe for every file system", () => {
    expect(safeName("Dune: Messiah")).toBe("Dune_ Messiah");
    expect(safeName('a/b\\c?*"<>|')).toBe("a_b_c______");
    expect(safeName("...hidden. ")).toBe("hidden");
    expect(safeName("CON")).toBe("CON_");
    // A folder a NAS makes, which is removed with all that is in it.
    expect(safeName("@eaDir")).toBe("@eaDir_");
    expect(safeName("@EADIR.")).toBe("@EADIR_");
    expect(safeName("  many   spaces\t")).toBe("many spaces");
    expect(safeName("x".repeat(300))).toHaveLength(100);
    expect(safeName("???")).toBe("___");
    expect(safeName("Café")).toBe("Café");
  });

  it("leaves room for an ending in the 255 bytes that Linux allows", () => {
    // Up to four bytes a character: Latin with an accent, Japanese, emoji.
    expect(safeName("é".repeat(110))).toBe("é".repeat(100));
    expect(safeName("本".repeat(100))).toBe("本".repeat(80));
    expect(safeName(`a${"本".repeat(100)}`)).toBe(`a${"本".repeat(79)}`);
    expect(safeName(`a${"📚".repeat(100)}`)).toBe(`a${"📚".repeat(59)}`);
    // A mark is a character of its own, as for the cut at 100.
    const marked = "本\u0302";
    expect(safeName(`a${marked.repeat(50)}`)).toBe(`a${marked.repeat(47)}本`);
  });

  it("takes no longer for a name full of dots and spaces", () => {
    const name = `a${". ".repeat(200_000)}b`;
    expect(safeName(`. ${name} .`, { whole: true })).toBe(name);
  });

  it("leaves a name whole when asked to", () => {
    expect(safeName(`${"本".repeat(100)}?.mp3`, { whole: true })).toBe(
      `${"本".repeat(100)}_.mp3`,
    );
  });
});
