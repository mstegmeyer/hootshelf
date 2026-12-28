import { createHash, randomBytes } from "node:crypto";

export const hashSecret = (secret: string) =>
  createHash("sha256").update(secret).digest("hex");

// Without the look-alikes l, o, 0 and 1; 32 of them, so a byte masks to one
// without bias: 5 bits a character.
const secretAlphabet = "abcdefghijkmnpqrstuvwxyz23456789";

export const randomSecret = (length: number) =>
  [...randomBytes(length)].map((byte) => secretAlphabet[byte & 31]).join("");
