import { describe, expect, it } from "vitest";
import { generatePassword, passwordAlphabet } from "./password";

describe("generatePassword", () => {
  it("makes 12 characters in three groups of four", () => {
    for (let i = 0; i < 200; i += 1) {
      const password = generatePassword();
      expect(password).toMatch(/^[^-]{4}-[^-]{4}-[^-]{4}$/);
      expect(password.replaceAll("-", "")).toHaveLength(12);
    }
  });

  it("uses only the unambiguous alphabet", () => {
    for (let i = 0; i < 200; i += 1) {
      for (const char of generatePassword().replaceAll("-", "")) {
        expect(passwordAlphabet).toContain(char);
      }
    }
    for (const ambiguous of ["0", "O", "1", "l", "I"]) {
      expect(passwordAlphabet).not.toContain(ambiguous);
    }
  });

  it("draws a different password each time", () => {
    const passwords = new Set(
      Array.from({ length: 50 }, () => generatePassword()),
    );
    expect(passwords.size).toBe(50);
  });
});
