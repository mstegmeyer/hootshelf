import { describe, expect, it } from "vitest";
import { safeName } from "./safe-name.ts";

describe("file names", () => {
  it("makes names safe for every file system", () => {
    expect(safeName("Dune: Messiah")).toBe("Dune_ Messiah");
    expect(safeName('a/b\\c?*"<>|')).toBe("a_b_c______");
    expect(safeName("...hidden. ")).toBe("hidden");
    expect(safeName("CON")).toBe("CON_");
    expect(safeName("  many   spaces\t")).toBe("many spaces");
    expect(safeName("x".repeat(300))).toHaveLength(100);
    expect(safeName("???")).toBe("___");
    expect(safeName("Café")).toBe("Café");
  });
});
