import { webcrypto } from "node:crypto";
import { expect, test } from "vitest";
import { newUser } from "./new-user.ts";

const random = (bytes: Uint8Array<ArrayBuffer>) =>
  void webcrypto.getRandomValues(bytes);
const add = (chosen: string, name = " Lena ", email = " lena@example.com ") =>
  newUser({ name, email, chosen }, random);

test("a name and an e-mail are enough: a password is made", () => {
  const user = add("");
  expect(user).toMatchObject({ name: "Lena", email: "lena@example.com" });
  expect(user?.password.length).toBeGreaterThanOrEqual(8);
});

test("a chosen password is taken as typed", () => {
  expect(add(" my own secret ")?.password).toBe(" my own secret ");
});

test("nobody is added without a name, an e-mail or with a short password", () => {
  expect(add("", " ")).toBeNull();
  expect(add("", "Lena", " ")).toBeNull();
  expect(add("1234567")).toBeNull();
});
