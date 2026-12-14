import { describe, expect, it } from "vitest";
import { generatePassword, passwordAlphabet } from "./password.ts";

const random = (bytes: Uint8Array<ArrayBuffer>) => {
  crypto.getRandomValues(bytes);
};

describe("generatePassword", () => {
  it("makes 12 characters in three groups of four", () => {
    for (let i = 0; i < 200; i += 1) {
      const password = generatePassword(random);
      expect(password).toMatch(/^[^-]{4}-[^-]{4}-[^-]{4}$/);
      expect(password.replaceAll("-", "")).toHaveLength(12);
    }
  });

  it("uses only the unambiguous alphabet", () => {
    for (let i = 0; i < 200; i += 1) {
      for (const char of generatePassword(random).replaceAll("-", "")) {
        expect(passwordAlphabet).toContain(char);
      }
    }
    for (const ambiguous of ["0", "O", "1", "l", "I"]) {
      expect(passwordAlphabet).not.toContain(ambiguous);
    }
  });

  it("draws a different password each time", () => {
    const passwords = new Set(
      Array.from({ length: 50 }, () => generatePassword(random)),
    );
    expect(passwords.size).toBe(50);
  });

  it("uses the given randomness and redraws biased bytes", () => {
    const limit = 256 - (256 % passwordAlphabet.length);
    let calls = 0;
    const password = generatePassword((bytes) => {
      calls += 1;
      if (calls === 1) {
        // Fill first call with biased bytes so it must redraw.
        bytes.fill(limit);
      } else {
        for (let i = 0; i < bytes.length; i += 1) {
          bytes[i] = i % passwordAlphabet.length;
        }
      }
    });

    expect(calls).toBe(2);
    const expected = Array.from({ length: 12 }, (_, i) =>
      passwordAlphabet.charAt(i),
    );
    expect(password).toBe(
      `${expected.slice(0, 4).join("")}-${expected.slice(4, 8).join("")}-${expected.slice(8, 12).join("")}`,
    );
  });
});
