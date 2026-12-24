import type { Language } from "@hootshelf/locales/web";
import type { Role } from "../../auth.ts";
import type { Member } from "./household.ts";

export const demoPassword = "hootshelf";

export const demoAccounts: {
  member: Member;
  name: string;
  email: string;
  role: Role;
  /** Null for the admin, so that visitors see the admin pages in theirs. */
  language: Language | null;
}[] = [
  {
    member: "mara",
    name: "Mara",
    email: "mara@example.com",
    role: "admin",
    language: null,
  },
  {
    member: "ben",
    name: "Ben",
    email: "ben@example.com",
    role: "member",
    language: "en",
  },
  {
    member: "theo",
    name: "Theo",
    email: "theo@example.com",
    role: "member",
    language: "de",
  },
  {
    member: "lea",
    name: "Léa",
    email: "lea@example.com",
    role: "member",
    language: "fr",
  },
  {
    member: "lucia",
    name: "Lucía",
    email: "lucia@example.com",
    role: "member",
    language: "es",
  },
  {
    member: "giulia",
    name: "Giulia",
    email: "giulia@example.com",
    role: "member",
    language: "it",
  },
  {
    member: "sanne",
    name: "Sanne",
    email: "sanne@example.com",
    role: "member",
    language: "nl",
  },
];

export const isDemoAccount = (email: string) =>
  demoAccounts.some((account) => account.email === email.toLowerCase());
