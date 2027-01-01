import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// The names that `styles.css` adds to Tailwind's own.
const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["page", "section"],
      radius: ["sheet", "card", "control", "panel", "round"],
      shadow: ["float"],
    },
  },
});

export const cn = (...inputs: ClassValue[]) => merge(clsx(inputs));
