import { expect, it } from "vitest";
import { cn } from "../../lib/cn";
import { buttonVariants } from "./button";

it.each(["small", "usual", "big"] as const)(
  "the height of a caller takes the place of the %s one",
  (size) => {
    const classes = cn(buttonVariants({ size }), "h-auto").split(" ");
    expect(classes.filter((name) => /(^|:)h-/.test(name))).toEqual(["h-auto"]);
  },
);
