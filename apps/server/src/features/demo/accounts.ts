import type { Role } from "../../auth.ts";
import type { Member } from "./household.ts";

export const demoPassword = "hootshelf";

export const demoAccounts: {
  member: Member;
  name: string;
  email: string;
  role: Role;
}[] = [
  { member: "mara", name: "Mara", email: "mara@example.com", role: "admin" },
  { member: "ben", name: "Ben", email: "ben@example.com", role: "member" },
  { member: "theo", name: "Theo", email: "theo@example.com", role: "member" },
];

export const isDemoAccount = (email: string) =>
  demoAccounts.some((account) => account.email === email.toLowerCase());
