import { expect, it } from "vitest";
import { cn } from "./cn";

it.each([
  ["text-page text-ink-muted", "text-page text-ink-muted"],
  ["text-page text-section", "text-section"],
  ["text-sm text-section", "text-section"],
  ["rounded-control rounded-full", "rounded-full"],
  ["rounded-lg rounded-round", "rounded-round"],
  ["shadow-lg shadow-float", "shadow-float"],
  ["h-(--h-usual) h-12", "h-12"],
  ["h-(--h-usual) h-auto min-h-10", "h-auto min-h-10"],
])("of `%s` leaves `%s`", (given, left) => {
  expect(cn(given)).toBe(left);
});
