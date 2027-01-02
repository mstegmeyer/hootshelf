import { generatePassword } from "@hootshelf/core";

/** What the admin typed; `chosen` is empty unless they chose a password. */
type Typed = { name: string; email: string; chosen: string };

export const canAdd = ({ name, email, chosen }: Typed) =>
  name.trim() !== "" &&
  email.trim() !== "" &&
  (chosen === "" || chosen.length >= 8);

/** The person to add, with a password made for them where none was chosen. */
export const newUser = (
  typed: Typed,
  random: (bytes: Uint8Array<ArrayBuffer>) => void,
) =>
  canAdd(typed)
    ? {
        name: typed.name.trim(),
        email: typed.email.trim(),
        password: typed.chosen || generatePassword(random),
      }
    : null;
